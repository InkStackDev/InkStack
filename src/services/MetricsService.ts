import http from "../infra/Http.ts";

/**
 * 后端 Registry::RenderJson 返回的单条指标
 */
export interface MetricSample {
    name: string;
    /** 后端已不再逐条下发 help，改由 MetricsPayload.helps 按指标名提供 */
    help?: string;
    type: "counter" | "gauge" | "histogram";
    labels: Record<string, string>;
    /** counter / gauge 的值 */
    value?: number;
    /** histogram 分桶，累计计数 */
    buckets?: Array<{ le: number; cumulative: number }>;
    /** histogram 样本总数 */
    count?: number;
    /** histogram 样本值总和（秒） */
    sum?: number;
}

export interface MetricsPayload {
    metrics?: MetricSample[];
    /** 指标名 -> 说明文本（后端按名去重，避免每条 series 重复携带） */
    helps?: Record<string, string>;
    /** 参与聚合的存活实例数 */
    instance_count?: number;
    /** Redis 聚合失败/不完整时为 true，此时只保证本实例数据 */
    degraded?: boolean;
}

export interface MetricsHistoryPoint {
    ts: number;
    qps: number;
    errors: number;
    error_rate: number;
    p95_ms: number;
    p99_ms: number;
    http_connections: number;
    ws_connections: number;
    online_users: number;
    instances: number;
    /** 该分钟内的应用层接收字节数（HTTP + WS） */
    rx_bytes: number;
    /** 该分钟内的应用层发送字节数（HTTP + WS） */
    tx_bytes: number;
}

export interface MetricsInstanceSummary {
    instance: string;
    role: "blog" | "gateway";
    pid: string;
    name: string;
    version: string;
    uptime_seconds: number;
    rss_kb: number;
    threads: number;
    fibers: number;
    http_connections: number;
    ws_connections: number;
    online_users: number;
    snapshot_age_seconds: number;
    /** 进程启动以来累计接收字节数 */
    rx_bytes: number;
    /** 进程启动以来累计发送字节数 */
    tx_bytes: number;
}

export interface MetricsOverviewPayload extends MetricsPayload {
    history?: MetricsHistoryPoint[];
    instances?: MetricsInstanceSummary[];
}

export interface RouteMetricsRow {
    /** 行唯一标识：`METHOD route`（缺少 method 标签时退化为 route） */
    key: string;
    route: string;
    /** HTTP 方法；滚动重启期间旧实例快照没有 method 标签时为空串 */
    method: string;
    requests: number;
    errors: number;
    /** 错误率，百分比 */
    errorRate: number;
    /** 当前 QPS（与上一次采样的增量换算） */
    recentQps: number;
    /** 启动以来平均 QPS */
    avgQps: number;
    /** 平均耗时（毫秒） */
    avgLatencyMs: number;
    /** P95 耗时（毫秒），null 表示超过最大桶 */
    p95Ms: number | null;
    /** P99 耗时（毫秒），null 表示超过最大桶 */
    p99Ms: number | null;
    /** 最大桶上界（毫秒） */
    maxBucketMs: number;
    buckets: Array<{ le: number; cumulative: number }>;
    count: number;
    /** 总耗时（秒） */
    sum: number;
}

export interface ServiceInfo {
    name: string;
    version: string;
    pid: string;
}

export interface ProcessMetrics {
    uptimeSeconds: number;
    rssKb: number;
    vmKb: number;
    threads: number;
    systemTotalKb: number;
    systemAvailableKb: number;
    fibers: number;
}

export interface ConnectionMetrics {
    http: number;
    /** WSServer 的 TCP 活跃连接数（含尚未完成握手/鉴权的连接） */
    ws: number;
    /** WSMgr 中已注册到设备表的 WebSocket 连接数 */
    wsDevices: number;
    onlineUsers: number;
}

export interface MetricsTotals {
    requests: number;
    errors: number;
    errorRate: number;
    recentQps: number;
    avgQps: number;
}

/**
 * 一次采样：行 key -> 累计请求数，用于换算 QPS 增量
 */
export interface RouteRateState {
    /** 采样时间戳（毫秒） */
    at: number;
    /** 行 key -> 累计请求数 */
    requests: Map<string, number>;
}

export interface MetricsSnapshot {
    service: ServiceInfo | null;
    process: ProcessMetrics;
    connections: ConnectionMetrics;
    totals: MetricsTotals;
    routes: RouteMetricsRow[];
    /** 参与聚合的存活实例数（后端未返回时按 1 处理） */
    instanceCount: number;
    /** 后端聚合降级（Redis 不可用/部分快照缺失） */
    degraded: boolean;
    /** 本次采样的 QPS 基线，下一次构建快照时回传 */
    rateState: RouteRateState;
}

interface RouteAccumulator {
    route: string;
    method: string;
    requests: number;
    errors: number;
    histogram: MetricSample | null;
}

const ROUTE_REQUESTS = "blog_http_requests_total";
const ROUTE_ERRORS = "blog_http_errors_total";
const ROUTE_DURATION = "blog_http_request_duration_seconds";

/**
 * 路由指标的行 key：方法与路径组合。
 * 后端以 route + method 两个标签区分 series，同一路径的不同方法必须分开统计。
 */
export function routeRowKey(method: string, route: string): string {
    return method ? `${method} ${route}` : route;
}

/**
 * 从累计分桶估算分位数。
 * 后端 JSON 只包含有限桶，样本落在最大桶之外时返回 null。
 */
function estimatePercentileMs(buckets: Array<{ le: number; cumulative: number }>, count: number, ratio: number): number | null {
    if (count <= 0 || buckets.length === 0) {
        return null;
    }

    const target = count * ratio;
    for (const bucket of buckets) {
        if (bucket.cumulative >= target) {
            return bucket.le * 1000;
        }
    }

    return null;
}

/**
 * 合并多个实例的 histogram 样本：同 le 的桶累加，count/sum 相加。
 */
function mergeHistogram(current: MetricSample | null, sample: MetricSample): MetricSample {
    if (!current) {
        return sample;
    }

    const buckets = new Map<number, number>();
    for (const bucket of current.buckets ?? []) {
        buckets.set(bucket.le, bucket.cumulative);
    }
    for (const bucket of sample.buckets ?? []) {
        buckets.set(bucket.le, (buckets.get(bucket.le) ?? 0) + bucket.cumulative);
    }

    return {
        ...current,
        buckets: Array.from(buckets.entries())
            .sort(([left], [right]) => left - right)
            .map(([le, cumulative]) => ({ le, cumulative })),
        count: (current.count ?? 0) + (sample.count ?? 0),
        sum: (current.sum ?? 0) + (sample.sum ?? 0),
    };
}

export class MetricsService {
    /**
     * 拉取聚合后的指标数据（metrics + instanceCount/degraded）
     */
    static async getMetrics(signal?: AbortSignal): Promise<MetricsPayload> {
        const response = await http.get<MetricsPayload>("/admin/metrics", signal ? { signal } : undefined);
        return response.data ?? {};
    }

    /**
     * 拉取运行指标总览（聚合指标 + 历史点 + 实例摘要）
     */
    static async getOverview(signal?: AbortSignal): Promise<MetricsOverviewPayload> {
        const response = await http.get<MetricsOverviewPayload>("/admin/metrics/overview", signal ? { signal } : undefined);
        return response.data ?? {};
    }

    /**
     * 将原始指标聚合成页面可直接消费的结构
     * @param samples 原始指标
     * @param instanceCount 参与聚合的实例数
     * @param degraded 后端聚合是否降级
     * @param previous 上一次采样的基线，用于换算当前 QPS
     * @param now 本次采样时间戳（毫秒）
     */
    static buildSnapshot(
        samples: MetricSample[],
        instanceCount = 1,
        degraded = false,
        previous: RouteRateState | null = null,
        now: number = Date.now(),
    ): MetricsSnapshot {
        const routes = new Map<string, RouteAccumulator>();
        const sumByName = new Map<string, number>();
        const maxByName = new Map<string, number>();
        const minByName = new Map<string, number>();
        const firstByName = new Map<string, MetricSample>();

        const addSum = (name: string, value?: number) => {
            if (typeof value === "number") {
                sumByName.set(name, (sumByName.get(name) ?? 0) + value);
            }
        };
        const addMax = (name: string, value?: number) => {
            if (typeof value === "number") {
                maxByName.set(name, Math.max(maxByName.get(name) ?? value, value));
            }
        };
        const addMin = (name: string, value?: number) => {
            if (typeof value === "number") {
                minByName.set(name, Math.min(minByName.get(name) ?? value, value));
            }
        };

        for (const sample of samples) {
            const route = sample.labels?.route;
            if (route) {
                const method = sample.labels?.method ?? "";
                const key = routeRowKey(method, route);
                let accumulator = routes.get(key);
                if (!accumulator) {
                    accumulator = { route, method, requests: 0, errors: 0, histogram: null };
                    routes.set(key, accumulator);
                }

                switch (sample.name) {
                    case ROUTE_REQUESTS:
                        accumulator.requests += sample.value ?? 0;
                        break;
                    case ROUTE_ERRORS:
                        accumulator.errors += sample.value ?? 0;
                        break;
                    case ROUTE_DURATION:
                        accumulator.histogram = mergeHistogram(accumulator.histogram, sample);
                        break;
                    default:
                        break;
                }
                continue;
            }

            if (!firstByName.has(sample.name)) {
                firstByName.set(sample.name, sample);
            }
            if (sample.name === "blog_info") {
                continue;
            }
            if (sample.name === "blog_process_uptime_seconds") {
                addMin(sample.name, sample.value);
            } else if (
                sample.name === "blog_online_users" ||
                sample.name === "blog_metrics_snapshot_age_seconds" ||
                sample.name.startsWith("blog_system_memory_")
            ) {
                addMax(sample.name, sample.value);
            } else {
                addSum(sample.name, sample.value);
            }
        }

        const sumValue = (name: string): number => sumByName.get(name) ?? 0;
        const maxValue = (name: string): number => maxByName.get(name) ?? 0;
        const minValue = (name: string): number => minByName.get(name) ?? 0;

        const info = firstByName.get("blog_info");
        const uptimeSeconds = minValue("blog_process_uptime_seconds");

        /**
         * 路由 QPS 由前端派生（后端只下发累计量）：
         * - 平均 QPS = requests / (运行时长 × 实例数)。聚合时 counter 求和、运行时长取最小值，
         *   不除以实例数会放大 N 倍。
         * - 当前 QPS = 相邻两次采样的 requests 增量 / 间隔；首次采样没有基线，退回平均 QPS。
         */
        const elapsedSeconds = previous && now > previous.at ? (now - previous.at) / 1000 : 0;
        const avgDenominator = uptimeSeconds * Math.max(1, instanceCount);

        const routeRows: RouteMetricsRow[] = Array.from(routes.entries()).map(([key, accumulator]) => {
            const histogram = accumulator.histogram;
            const buckets = histogram?.buckets ?? [];
            const count = histogram?.count ?? 0;
            const sum = histogram?.sum ?? 0;
            const avgQps = avgDenominator > 0 ? accumulator.requests / avgDenominator : 0;

            let recentQps = avgQps;
            const previousRequests = previous?.requests.get(key);
            if (elapsedSeconds > 0 && previousRequests !== undefined) {
                const delta = accumulator.requests - previousRequests;
                recentQps = delta > 0 ? delta / elapsedSeconds : 0;
            }

            return {
                key,
                route: accumulator.route,
                method: accumulator.method,
                requests: accumulator.requests,
                errors: accumulator.errors,
                errorRate: accumulator.requests > 0 ? (accumulator.errors / accumulator.requests) * 100 : 0,
                recentQps,
                avgQps,
                avgLatencyMs: count > 0 ? (sum / count) * 1000 : 0,
                p95Ms: estimatePercentileMs(buckets, count, 0.95),
                p99Ms: estimatePercentileMs(buckets, count, 0.99),
                maxBucketMs: buckets.length > 0 ? buckets[buckets.length - 1].le * 1000 : 0,
                buckets,
                count,
                sum,
            };
        });

        routeRows.sort((a, b) => b.requests - a.requests);

        const totalRequests = routeRows.reduce((total, row) => total + row.requests, 0);
        const totalErrors = routeRows.reduce((total, row) => total + row.errors, 0);

        return {
            service: info
                ? {
                      name: info.labels.name ?? "",
                      version: info.labels.version ?? "",
                      pid: info.labels.pid ?? "",
                  }
                : null,
            process: {
                uptimeSeconds,
                rssKb: sumValue("blog_process_resident_memory_kb"),
                vmKb: sumValue("blog_process_virtual_memory_kb"),
                threads: sumValue("blog_process_threads"),
                systemTotalKb: maxValue("blog_system_memory_total_kb"),
                systemAvailableKb: maxValue("blog_system_memory_available_kb"),
                fibers: sumValue("blog_fibers"),
            },
            connections: {
                http: sumValue("blog_http_active_connections"),
                ws: sumValue("blog_ws_active_connections"),
                wsDevices: sumValue("blog_ws_online_devices"),
                onlineUsers: maxValue("blog_online_users"),
            },
            totals: {
                requests: totalRequests,
                errors: totalErrors,
                errorRate: totalRequests > 0 ? (totalErrors / totalRequests) * 100 : 0,
                recentQps: routeRows.reduce((total, row) => total + row.recentQps, 0),
                avgQps: avgDenominator > 0 ? totalRequests / avgDenominator : 0,
            },
            routes: routeRows,
            instanceCount,
            degraded,
            rateState: {
                at: now,
                requests: new Map(routeRows.map((row) => [row.key, row.requests])),
            },
        };
    }
}

export default MetricsService;
