import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { useTranslation } from "react-i18next";
import type { ECharts, EChartsOption } from "@/utils/Echarts";
import { FaClock, FaExclamationTriangle, FaNetworkWired, FaServer, FaSync, FaTachometerAlt, FaUsers } from "react-icons/fa";
import Button from "@/components/button/Button";
import PageHeader from "@/components/pageHeader/PageHeader";
import ErrorState from "@/components/errorState/ErrorState";
import Loading from "@/components/loading/Loading";
import Selector from "@/components/selector/Selector";
import Switch from "@/components/switch/Switch";
import Modal from "@/components/modal/Modal";
import { useTheme } from "@/contexts/ThemeContext";
import { useAsyncResource } from "@/hooks/UseAsyncResource";
import MetricsService, {
    type MetricsHistoryPoint,
    type MetricsInstanceSummary,
    type MetricsOverviewPayload,
    type RouteMetricsRow,
} from "@/services/MetricsService.ts";
import { getThemeFontFamily } from "@/utils/ThemeFont";
import styles from "./Metrics.module.css";

const REFRESH_OPTIONS = [
    { label: "10 秒", value: 10 },
    { label: "30 秒", value: 30 },
    { label: "60 秒", value: 60 },
];

const RANGE_OPTIONS = [
    { label: "1h", value: 1 },
    { label: "6h", value: 6 },
    { label: "24h", value: 24 },
];

const SLO_MS = 100;

function cssColor(name: string, fallback: string): string {
    if (typeof window === "undefined") {
        return fallback;
    }
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
}

function formatNumber(value: number, digits = 0): string {
    return value.toLocaleString(undefined, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });
}

function formatMs(value: number): string {
    if (!Number.isFinite(value) || value <= 0) {
        return "--";
    }
    if (value < 1) {
        return `${(value * 1000).toFixed(0)} μs`;
    }
    if (value < 1000) {
        return `${value.toFixed(0)} ms`;
    }
    return `${(value / 1000).toFixed(2)} s`;
}

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 B";
    }
    if (bytes < 1024) {
        return `${bytes.toFixed(0)} B`;
    }
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }
    if (bytes < 1024 * 1024 * 1024) {
        return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatMemory(kb: number): string {
    if (!Number.isFinite(kb) || kb <= 0) {
        return "--";
    }
    const mb = kb / 1024;
    if (mb >= 1024) {
        return `${(mb / 1024).toFixed(1)} GB`;
    }
    return `${mb.toFixed(0)} MB`;
}

function formatUptime(seconds: number): string {
    const value = Math.max(0, Math.floor(seconds));
    const days = Math.floor(value / 86400);
    const hours = Math.floor((value % 86400) / 3600);
    if (days > 0) {
        return `${days}d ${hours}h`;
    }
    const minutes = Math.floor((value % 3600) / 60);
    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
}

function formatTime(ts: number): string {
    return new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function methodClass(method: string): string {
    switch (method.toUpperCase()) {
        case "POST":
            return styles.methodPost;
        case "PUT":
        case "PATCH":
            return styles.methodPut;
        case "DELETE":
            return styles.methodDelete;
        default:
            return "";
    }
}

function instanceHealthy(instance: MetricsInstanceSummary): boolean {
    return instance.snapshot_age_seconds >= 0 && instance.snapshot_age_seconds <= 30;
}

function buildSeries(points: MetricsHistoryPoint[], fallback: MetricsHistoryPoint): MetricsHistoryPoint[] {
    return points.length > 0 ? points : [fallback];
}

function dedupeInstances(instances: MetricsInstanceSummary[]): MetricsInstanceSummary[] {
    const merged = new Map<string, MetricsInstanceSummary>();
    for (const instance of instances) {
        const key = `${instance.role}:${instance.instance}`;
        const prev = merged.get(key);
        if (!prev) {
            merged.set(key, instance);
            continue;
        }
        const newest = instance.uptime_seconds < prev.uptime_seconds ? instance : prev;
        merged.set(key, {
            ...newest,
            http_connections: Math.max(prev.http_connections, instance.http_connections),
            ws_connections: Math.max(prev.ws_connections, instance.ws_connections),
            online_users: Math.max(prev.online_users, instance.online_users),
            snapshot_age_seconds: Math.max(prev.snapshot_age_seconds, instance.snapshot_age_seconds),
        });
    }
    return Array.from(merged.values());
}

const Metrics: FC = () => {
    const { t } = useTranslation("admin");
    const { theme } = useTheme();

    const [autoRefresh, setAutoRefresh] = useState(false);
    const [refreshInterval, setRefreshInterval] = useState(30);
    const [rangeHours, setRangeHours] = useState(1);
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const [selectedRoute, setSelectedRoute] = useState<RouteMetricsRow | null>(null);
    const [echartsModule, setEchartsModule] = useState<typeof import("@/utils/Echarts") | null>(null);

    const qpsRef = useRef<HTMLDivElement>(null);
    const latencyRef = useRef<HTMLDivElement>(null);
    const errorsRef = useRef<HTMLDivElement>(null);
    const connectionsRef = useRef<HTMLDivElement>(null);
    const trafficRef = useRef<HTMLDivElement>(null);
    const qpsChart = useRef<ECharts | null>(null);
    const latencyChart = useRef<ECharts | null>(null);
    const errorsChart = useRef<ECharts | null>(null);
    const connectionsChart = useRef<ECharts | null>(null);
    const trafficChart = useRef<ECharts | null>(null);

    useEffect(() => {
        let cancelled = false;
        void import("@/utils/Echarts").then((module) => {
            if (!cancelled) {
                setEchartsModule(module);
            }
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const fetcher = useCallback((signal: AbortSignal) => MetricsService.getOverview(signal), []);
    const {
        data: payload,
        loading,
        error,
        reload,
    } = useAsyncResource<MetricsOverviewPayload>(fetcher, [], {
        timeoutMs: 15000,
    });

    const snapshot = useMemo(() => {
        if (!payload) {
            return null;
        }
        return MetricsService.buildSnapshot(payload.metrics ?? [], payload.instance_count ?? 1, payload.degraded ?? false, null);
    }, [payload]);

    useEffect(() => {
        if (payload) {
            setLastUpdated(new Date());
        }
    }, [payload]);

    useEffect(() => {
        if (!autoRefresh) {
            return;
        }
        const timer = window.setInterval(reload, refreshInterval * 1000);
        return () => window.clearInterval(timer);
    }, [autoRefresh, refreshInterval, reload]);

    const instances = dedupeInstances(payload?.instances ?? []);
    const healthyInstances = instances.filter(instanceHealthy).length;
    const staleInstances = instances.length - healthyInstances;
    const history = payload?.history ?? [];
    const filteredHistory = useMemo(() => {
        const cutoff = Date.now() / 1000 - rangeHours * 3600;
        return history.filter((point) => point.ts >= cutoff);
    }, [history, rangeHours]);

    const fallbackPoint = useMemo<MetricsHistoryPoint>(
        () => ({
            ts: Math.floor(Date.now() / 1000),
            qps: snapshot?.totals.recentQps ?? 0,
            errors: snapshot?.totals.errors ?? 0,
            error_rate: snapshot?.totals.errorRate ?? 0,
            p95_ms: 0,
            p99_ms: 0,
            http_connections: snapshot?.connections.http ?? 0,
            ws_connections: snapshot?.connections.ws ?? 0,
            online_users: snapshot?.connections.onlineUsers ?? 0,
            instances: snapshot?.instanceCount ?? 0,
            rx_bytes: 0,
            tx_bytes: 0,
        }),
        [snapshot],
    );
    const chartPoints = useMemo(() => buildSeries(filteredHistory, fallbackPoint), [filteredHistory, fallbackPoint]);
    const current = chartPoints[chartPoints.length - 1] ?? fallbackPoint;

    const currentQps = current.qps;
    const currentErrorRate = current.error_rate;
    const currentP95 = current.p95_ms;
    const currentP99 = current.p99_ms;
    const currentHttp = current.http_connections;
    const currentWs = current.ws_connections;
    const currentOnline = current.online_users;
    const currentRx = current.rx_bytes;
    const currentTx = current.tx_bytes;
    const totalInstances = instances.length || snapshot?.instanceCount || 0;
    const serviceHealthy = !payload?.degraded && staleInstances === 0;

    const routeRows = useMemo(() => {
        if (!snapshot) {
            return [] as RouteMetricsRow[];
        }
        return [...snapshot.routes].sort((a, b) => b.recentQps - a.recentQps || b.requests - a.requests).slice(0, 6);
    }, [snapshot]);

    const chartFont = getThemeFontFamily();

    const chartColors = {
        text: cssColor("--text-primary", "#111827"),
        muted: cssColor("--text-tertiary", "#6b7280"),
        card: cssColor("--card-bg", "#ffffff"),
        border: cssColor("--border-primary", "#e5e7eb"),
        split: cssColor("--border-secondary", "#f0f1f3"),
    };

    const baseTooltip = {
        trigger: "axis" as const,
        backgroundColor: chartColors.card,
        borderColor: chartColors.border,
        borderWidth: 1,
        textStyle: { color: chartColors.text, fontSize: 11, fontFamily: chartFont },
    };

    const axisStyle = {
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: chartColors.muted, fontSize: 10, fontFamily: chartFont },
        splitLine: { lineStyle: { color: chartColors.split, type: "dashed" as const } },
    };

    useEffect(() => {
        if (!echartsModule || !qpsRef.current) {
            return;
        }
        const chart = qpsChart.current ?? echartsModule.init(qpsRef.current, theme === "dark" ? "dark" : "light");
        qpsChart.current = chart;
        const option: EChartsOption = {
            textStyle: { fontFamily: chartFont },
            tooltip: {
                ...baseTooltip,
                formatter: (params: any) => {
                    const point = Array.isArray(params) ? params[0] : params;
                    const item = chartPoints[point?.dataIndex];
                    return item ? `${formatTime(item.ts)}<br/><b>${Number(item.qps).toFixed(2)}</b> QPS` : "";
                },
            },
            grid: { left: 42, right: 26, top: 18, bottom: 26 },
            xAxis: {
                type: "category",
                boundaryGap: false,
                data: chartPoints.map((point) => formatTime(point.ts)),
                ...axisStyle,
                splitLine: { show: false },
                axisLabel: { ...axisStyle.axisLabel, interval: Math.max(0, Math.floor(chartPoints.length / 6)) },
            },
            yAxis: { type: "value", ...axisStyle, minInterval: 1 },
            series: [
                {
                    type: "line",
                    data: chartPoints.map((point) => point.qps),
                    smooth: 0.25,
                    symbol: "none",
                    lineStyle: { width: 2, color: "#4361ee" },
                    areaStyle: {
                        color: new echartsModule.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: "rgba(67,97,238,0.24)" },
                            { offset: 1, color: "rgba(67,97,238,0.01)" },
                        ]),
                    },
                },
            ],
        };
        chart.setOption(option, true);
        const resize = () => chart.resize();
        window.addEventListener("resize", resize);
        return () => window.removeEventListener("resize", resize);
    }, [echartsModule, theme, chartPoints, chartFont]);

    useEffect(() => {
        if (!echartsModule || !latencyRef.current) {
            return;
        }
        const chart = latencyChart.current ?? echartsModule.init(latencyRef.current, theme === "dark" ? "dark" : "light");
        latencyChart.current = chart;
        const option: EChartsOption = {
            textStyle: { fontFamily: chartFont },
            tooltip: {
                ...baseTooltip,
                formatter: (params: any) => {
                    const list = Array.isArray(params) ? params : [params];
                    const index = list[0]?.dataIndex ?? 0;
                    const item = chartPoints[index];
                    if (!item) {
                        return "";
                    }
                    return `${formatTime(item.ts)}<br/>P95 <b>${formatMs(item.p95_ms)}</b><br/>P99 <b>${formatMs(item.p99_ms)}</b>`;
                },
            },
            legend: {
                top: 0,
                right: 0,
                itemWidth: 8,
                itemHeight: 8,
                textStyle: { color: chartColors.muted, fontSize: 10 },
                data: ["P95", "P99"],
            },
            grid: { left: 48, right: 26, top: 26, bottom: 26 },
            xAxis: {
                type: "category",
                boundaryGap: false,
                data: chartPoints.map((point) => formatTime(point.ts)),
                ...axisStyle,
                splitLine: { show: false },
                axisLabel: { ...axisStyle.axisLabel, interval: Math.max(0, Math.floor(chartPoints.length / 6)) },
            },
            yAxis: { type: "value", ...axisStyle, minInterval: 1 },
            series: [
                {
                    name: "P95",
                    type: "line",
                    data: chartPoints.map((point) => point.p95_ms),
                    smooth: 0.2,
                    symbol: "none",
                    lineStyle: { width: 2, color: "#d97706" },
                    markLine: {
                        silent: true,
                        symbol: "none",
                        label: { formatter: "SLO 100ms", fontSize: 9, color: "#dc2626" },
                        lineStyle: { color: "#dc2626", type: "dashed", width: 1 },
                        data: [{ yAxis: SLO_MS }],
                    },
                },
                {
                    name: "P99",
                    type: "line",
                    data: chartPoints.map((point) => point.p99_ms),
                    smooth: 0.2,
                    symbol: "none",
                    lineStyle: { width: 1.5, color: "#7c3aed", type: "dashed" },
                },
            ],
        };
        chart.setOption(option, true);
        const resize = () => chart.resize();
        window.addEventListener("resize", resize);
        return () => window.removeEventListener("resize", resize);
    }, [echartsModule, theme, chartPoints, chartFont]);

    useEffect(() => {
        if (!echartsModule || !errorsRef.current) {
            return;
        }
        const chart = errorsChart.current ?? echartsModule.init(errorsRef.current, theme === "dark" ? "dark" : "light");
        errorsChart.current = chart;
        const option: EChartsOption = {
            textStyle: { fontFamily: chartFont },
            tooltip: {
                ...baseTooltip,
                formatter: (params: any) => {
                    const point = Array.isArray(params) ? params[0] : params;
                    const item = chartPoints[point?.dataIndex];
                    return item ? `${formatTime(item.ts)}<br/><b>${formatNumber(item.errors)}</b> 错误` : "";
                },
            },
            grid: { left: 42, right: 26, top: 18, bottom: 26 },
            xAxis: {
                type: "category",
                data: chartPoints.map((point) => formatTime(point.ts)),
                ...axisStyle,
                splitLine: { show: false },
                axisLabel: { ...axisStyle.axisLabel, interval: Math.max(0, Math.floor(chartPoints.length / 6)) },
            },
            yAxis: { type: "value", ...axisStyle, minInterval: 1 },
            series: [
                {
                    type: "bar",
                    data: chartPoints.map((point) => point.errors),
                    barMaxWidth: 14,
                    itemStyle: { color: "#f59e0b", borderRadius: [2, 2, 0, 0] },
                },
            ],
        };
        chart.setOption(option, true);
        const resize = () => chart.resize();
        window.addEventListener("resize", resize);
        return () => window.removeEventListener("resize", resize);
    }, [echartsModule, theme, chartPoints, chartFont]);

    useEffect(() => {
        if (!echartsModule || !connectionsRef.current) {
            return;
        }
        const chart = connectionsChart.current ?? echartsModule.init(connectionsRef.current, theme === "dark" ? "dark" : "light");
        connectionsChart.current = chart;
        const option: EChartsOption = {
            textStyle: { fontFamily: chartFont },
            tooltip: {
                ...baseTooltip,
                formatter: (params: any) => {
                    const list = Array.isArray(params) ? params : [params];
                    const index = list[0]?.dataIndex ?? 0;
                    const item = chartPoints[index];
                    if (!item) {
                        return "";
                    }
                    return `${formatTime(item.ts)}<br/>HTTP <b>${formatNumber(item.http_connections)}</b><br/>WS <b>${formatNumber(item.ws_connections)}</b>`;
                },
            },
            legend: {
                top: 0,
                right: 0,
                itemWidth: 8,
                itemHeight: 8,
                textStyle: { color: chartColors.muted, fontSize: 10 },
                data: ["HTTP", "WS"],
            },
            grid: { left: 48, right: 26, top: 26, bottom: 26 },
            xAxis: {
                type: "category",
                boundaryGap: false,
                data: chartPoints.map((point) => formatTime(point.ts)),
                ...axisStyle,
                splitLine: { show: false },
                axisLabel: { ...axisStyle.axisLabel, interval: Math.max(0, Math.floor(chartPoints.length / 6)) },
            },
            yAxis: { type: "value", ...axisStyle, minInterval: 1 },
            series: [
                {
                    name: "HTTP",
                    type: "line",
                    data: chartPoints.map((point) => point.http_connections),
                    smooth: 0.25,
                    symbol: "none",
                    lineStyle: { width: 1.5, color: "#10b981", type: "dashed" },
                },
                {
                    name: "WS",
                    type: "line",
                    data: chartPoints.map((point) => point.ws_connections),
                    smooth: 0.25,
                    symbol: "none",
                    lineStyle: { width: 2, color: "#059669" },
                    areaStyle: {
                        color: new echartsModule.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: "rgba(16,185,129,0.16)" },
                            { offset: 1, color: "rgba(16,185,129,0.01)" },
                        ]),
                    },
                },
            ],
        };
        chart.setOption(option, true);
        const resize = () => chart.resize();
        window.addEventListener("resize", resize);
        return () => window.removeEventListener("resize", resize);
    }, [echartsModule, theme, chartPoints, chartFont]);

    useEffect(() => {
        if (!echartsModule || !trafficRef.current) {
            return;
        }
        const chart = trafficChart.current ?? echartsModule.init(trafficRef.current, theme === "dark" ? "dark" : "light");
        trafficChart.current = chart;
        const option: EChartsOption = {
            textStyle: { fontFamily: chartFont },
            tooltip: {
                ...baseTooltip,
                formatter: (params: any) => {
                    const list = Array.isArray(params) ? params : [params];
                    const index = list[0]?.dataIndex ?? 0;
                    const item = chartPoints[index];
                    if (!item) {
                        return "";
                    }
                    return `${formatTime(item.ts)}<br/>接收 <b>${formatBytes(item.rx_bytes)}</b><br/>发送 <b>${formatBytes(item.tx_bytes)}</b>`;
                },
            },
            legend: {
                top: 0,
                right: 0,
                itemWidth: 8,
                itemHeight: 8,
                textStyle: { color: chartColors.muted, fontSize: 10 },
                data: ["接收", "发送"],
            },
            grid: { left: 58, right: 26, top: 26, bottom: 26 },
            xAxis: {
                type: "category",
                boundaryGap: false,
                data: chartPoints.map((point) => formatTime(point.ts)),
                ...axisStyle,
                splitLine: { show: false },
                axisLabel: { ...axisStyle.axisLabel, interval: Math.max(0, Math.floor(chartPoints.length / 10)) },
            },
            yAxis: {
                type: "value",
                ...axisStyle,
                axisLabel: { ...axisStyle.axisLabel, formatter: (value: number) => `${(value / 1024).toFixed(1)}K` },
            },
            series: [
                {
                    name: "接收",
                    type: "line",
                    data: chartPoints.map((point) => point.rx_bytes),
                    smooth: 0.25,
                    symbol: "none",
                    lineStyle: { width: 2, color: cssColor("--accent-primary", "#2563eb") },
                    areaStyle: {
                        color: new echartsModule.graphic.LinearGradient(0, 0, 0, 1, [
                            { offset: 0, color: "rgba(37,99,235,0.16)" },
                            { offset: 1, color: "rgba(37,99,235,0.01)" },
                        ]),
                    },
                },
                {
                    name: "发送",
                    type: "line",
                    data: chartPoints.map((point) => point.tx_bytes),
                    smooth: 0.25,
                    symbol: "none",
                    lineStyle: { width: 1.5, color: "#f59e0b", type: "dashed" },
                },
            ],
        };
        chart.setOption(option, true);
        const resize = () => chart.resize();
        window.addEventListener("resize", resize);
        return () => window.removeEventListener("resize", resize);
    }, [echartsModule, theme, chartPoints, chartFont]);

    useEffect(() => {
        return () => {
            qpsChart.current?.dispose();
            latencyChart.current?.dispose();
            errorsChart.current?.dispose();
            connectionsChart.current?.dispose();
            trafficChart.current?.dispose();
            qpsChart.current = null;
            latencyChart.current = null;
            errorsChart.current = null;
            connectionsChart.current = null;
            trafficChart.current = null;
        };
    }, []);

    const exportJson = useCallback(() => {
        if (!payload) {
            return;
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `metrics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
        anchor.click();
        URL.revokeObjectURL(url);
    }, [payload]);

    if (loading && !snapshot) {
        return (
            <div className={styles.metrics}>
                <Loading size="large" />
            </div>
        );
    }

    if (error && !snapshot) {
        return (
            <div className={styles.metrics}>
                <ErrorState
                    title={t("metrics.errorTitle")}
                    message={error instanceof Error ? error.message : undefined}
                    icon={<FaExclamationTriangle />}
                    actionText={t("metrics.errorRetry")}
                    onAction={reload}
                />
            </div>
        );
    }

    if (!snapshot) {
        return null;
    }

    const alerts: Array<{ title: string; desc: string; tone: "warn" | "error" | "ok" }> = [];
    if (payload?.degraded) {
        alerts.push({ title: "指标聚合降级", desc: "Redis 快照不完整，当前仅展示可达实例。", tone: "error" });
    }
    if (staleInstances > 0) {
        alerts.push({
            title: `${staleInstances} 个实例快照过期`,
            desc: "超过 30 秒未上报，检查进程存活与 Redis 连通性。",
            tone: "warn",
        });
    }
    if (currentP95 > SLO_MS) {
        alerts.push({
            title: `P95 超过 ${SLO_MS}ms`,
            desc: `当前 P95 ${formatMs(currentP95)}，优先检查慢路由。`,
            tone: "warn",
        });
    }
    if (alerts.length === 0) {
        alerts.push({ title: "依赖正常", desc: "实例快照完整，P95 在 SLO 内。", tone: "ok" });
    }

    const kpis = [
        { label: "当前 QPS", value: currentQps.toFixed(2), unit: "req/s", hint: `实例 ${totalInstances}` },
        { label: "错误率", value: currentErrorRate.toFixed(2), unit: "%", hint: `错误 ${formatNumber(current.errors)}` },
        { label: "P95 延迟", value: formatMs(currentP95), hint: `SLO ${SLO_MS}ms`, warn: currentP95 > SLO_MS },
        { label: "P99 延迟", value: formatMs(currentP99), hint: "全链路聚合" },
        { label: "HTTP 连接", value: formatNumber(currentHttp), unit: "active", hint: "Blog 实例" },
        { label: "WS 连接", value: formatNumber(currentWs), unit: "conn", hint: "Gateway 实例" },
        { label: "在线用户", value: formatNumber(currentOnline), unit: "users", hint: "去重" },
        {
            label: "实例",
            value: `${healthyInstances}/${totalInstances}`,
            unit: "healthy",
            hint: totalInstances > 0 && healthyInstances < totalInstances ? "有实例未上报" : "全部在线",
            warn: totalInstances > 0 && healthyInstances < totalInstances,
        },
    ];

    return (
        <div className={styles.metrics}>
            <PageHeader
                title={t("metrics.title")}
                description="先看有没有事，再看哪里慢。聚合 QPS、延迟、错误、连接与实例健康。"
                actions={
                    <>
                        <span className={styles.lastUpdated}>
                            {lastUpdated ? t("metrics.lastUpdated", { time: lastUpdated.toLocaleTimeString() }) : ""}
                        </span>
                        <Button variant="outline" size="small" onClick={exportJson}>
                            导出 JSON
                        </Button>
                        <Button size="small" loading={loading} onClick={reload}>
                            <FaSync /> {t("metrics.refresh")}
                        </Button>
                        <div className={styles.autoRefresh}>
                            <Switch checked={autoRefresh} onChange={setAutoRefresh} size="small" />
                            <span>{t("metrics.autoRefresh")}</span>
                        </div>
                        <Selector
                            className={styles.intervalSelector}
                            options={REFRESH_OPTIONS}
                            value={refreshInterval}
                            onChange={(value) => setRefreshInterval(Number(value))}
                            disabled={!autoRefresh}
                            size="small"
                        />
                    </>
                }
            />

            {error ? (
                <div className={styles.errorBanner}>
                    <FaExclamationTriangle />
                    <span>{t("metrics.staleError")}</span>
                </div>
            ) : null}

            <div className={styles.shell}>
                <div className={styles.hero}>
                    <div className={styles.heroMain}>
                        <span className={`${styles.healthDot} ${serviceHealthy ? "" : styles.warn}`} />
                        <span className={styles.heroTitle}>{serviceHealthy ? "集群运行正常" : "集群有异常"}</span>
                        <span>
                            {totalInstances} 实例 · {instances.filter((item) => item.role === "blog").length} API ·{" "}
                            {instances.filter((item) => item.role === "gateway").length} GW
                        </span>
                    </div>
                    <div className={styles.heroMeta}>
                        <div className={styles.rangeTabs}>
                            {RANGE_OPTIONS.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    className={`${styles.rangeTab} ${rangeHours === option.value ? styles.rangeTabActive : ""}`}
                                    onClick={() => setRangeHours(option.value)}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                        <span>
                            <FaClock /> 最近采样 {formatTime(current.ts)}
                        </span>
                    </div>
                </div>

                <div className={styles.kpis}>
                    {kpis.map((kpi) => (
                        <div key={kpi.label} className={styles.kpi}>
                            <div className={styles.kpiLabel}>{kpi.label}</div>
                            <div className={styles.kpiValue}>
                                {kpi.value}
                                {kpi.unit ? <small>{kpi.unit}</small> : null}
                            </div>
                            <div className={`${styles.kpiHint} ${kpi.warn ? styles.warn : ""}`}>{kpi.hint}</div>
                        </div>
                    ))}
                </div>

                <div className={styles.charts}>
                    <div className={styles.chartCard}>
                        <div className={styles.chartHead}>
                            <div>
                                <div className={styles.chartTitle}>流量趋势</div>
                                <div className={styles.chartSub}>QPS · 按分钟聚合</div>
                            </div>
                            <div className={styles.chartValue}>
                                {currentQps.toFixed(2)}
                                <small>req/s</small>
                            </div>
                        </div>
                        <div ref={qpsRef} className={styles.chartBox} />
                    </div>

                    <div className={styles.chartCard}>
                        <div className={styles.chartHead}>
                            <div>
                                <div className={styles.chartTitle}>延迟</div>
                                <div className={styles.chartSub}>P95 / P99 · 毫秒</div>
                            </div>
                            <div className={styles.chartValue}>
                                {formatMs(currentP95)}
                                <small>P95</small>
                            </div>
                        </div>
                        <div ref={latencyRef} className={styles.chartBox} />
                    </div>

                    <div className={styles.chartCard}>
                        <div className={styles.chartHead}>
                            <div>
                                <div className={styles.chartTitle}>错误数</div>
                                <div className={styles.chartSub}>业务错误 · 每分钟</div>
                            </div>
                            <div className={styles.chartValue}>
                                {formatNumber(current.errors)}
                                <small>1m</small>
                            </div>
                        </div>
                        <div ref={errorsRef} className={styles.chartBox} />
                    </div>

                    <div className={styles.chartCard}>
                        <div className={styles.chartHead}>
                            <div>
                                <div className={styles.chartTitle}>连接数</div>
                                <div className={styles.chartSub}>HTTP / WS · 当前连接</div>
                            </div>
                            <div className={styles.chartValue}>
                                {formatNumber(currentWs)}
                                <small>WS</small>
                            </div>
                        </div>
                        <div ref={connectionsRef} className={styles.chartBox} />
                    </div>

                    <div className={`${styles.chartCard} ${styles.chartCardWide}`}>
                        <div className={styles.chartHead}>
                            <div>
                                <div className={styles.chartTitle}>应用层流量</div>
                                <div className={styles.chartSub}>HTTP 请求/响应 + WS 帧 · 每分钟</div>
                            </div>
                            <div className={styles.chartValue}>
                                {formatBytes(currentRx + currentTx)}
                                <small>1m 合计</small>
                            </div>
                        </div>
                        <div ref={trafficRef} className={styles.chartBox} />
                    </div>
                </div>

                <div className={styles.bottom}>
                    <div className={styles.tableCard}>
                        <div className={styles.cardHead}>
                            <div>
                                <div className={styles.cardTitle}>路由指标</div>
                                <div className={styles.cardHint}>{snapshot.routes.length} 条有流量路由 · 按当前 QPS 排序</div>
                            </div>
                            <span className={styles.cardHint}>TOP 6</span>
                        </div>
                        <table className={styles.routeTable}>
                            <thead>
                                <tr>
                                    <th>路由</th>
                                    <th>请求</th>
                                    <th>QPS</th>
                                    <th>错误率</th>
                                    <th>P95</th>
                                    <th>P99</th>
                                    <th>详情</th>
                                </tr>
                            </thead>
                            <tbody>
                                {routeRows.map((row) => (
                                    <tr key={row.key} className={styles.routeRowClickable} onClick={() => setSelectedRoute(row)}>
                                        <td>
                                            <span className={`${styles.method} ${methodClass(row.method)}`}>
                                                {row.method || "GET"}
                                            </span>
                                            <span className={styles.routeName} title={row.route}>
                                                {row.route}
                                            </span>
                                        </td>
                                        <td>{formatNumber(row.requests)}</td>
                                        <td>{row.recentQps.toFixed(2)}</td>
                                        <td className={row.errorRate > 0.5 ? styles.errHigh : ""}>{row.errorRate.toFixed(2)}%</td>
                                        <td>{row.p95Ms === null ? "--" : formatMs(row.p95Ms)}</td>
                                        <td>{row.p99Ms === null ? "--" : formatMs(row.p99Ms)}</td>
                                        <td>
                                            <button
                                                type="button"
                                                className={styles.detailBtn}
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    setSelectedRoute(row);
                                                }}
                                            >
                                                查看
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className={styles.side}>
                        <div className={styles.sideCard}>
                            <div className={styles.cardHead}>
                                <div className={styles.cardTitle}>实例矩阵</div>
                                <span className={styles.cardHint}>
                                    {healthyInstances}/{totalInstances} 在线
                                </span>
                            </div>
                            <div className={styles.matrix}>
                                {instances.map((instance) => (
                                    <div key={`${instance.instance}:${instance.pid}`} className={styles.matrixRow}>
                                        <div className={styles.matrixName}>
                                            <span className={`${styles.statusDot} ${instanceHealthy(instance) ? "" : styles.warn}`} />
                                            <span>
                                                {instance.role === "gateway" ? "gateway" : "server"}_{instance.instance}
                                            </span>
                                            <span className={styles.matrixRole}>{instance.role}</span>
                                        </div>
                                        <div className={styles.matrixStats}>
                                            <span>{formatUptime(instance.uptime_seconds)}</span>
                                            <span>
                                                <strong>{formatMemory(instance.rss_kb)}</strong>
                                            </span>
                                            <span>
                                                conn{" "}
                                                <strong>{formatNumber(instance.http_connections + instance.ws_connections)}</strong>
                                            </span>
                                        </div>
                                    </div>
                                ))}
                                {instances.length === 0 ? <div className={styles.cardHint}>暂无实例快照</div> : null}
                            </div>
                        </div>

                        <div className={styles.sideCard}>
                            <div className={styles.cardHead}>
                                <div className={styles.cardTitle}>需要关注</div>
                                <span className={styles.cardHint}>{alerts.length} 项</span>
                            </div>
                            <div className={styles.alerts}>
                                {alerts.map((alert) => (
                                    <div
                                        key={alert.title}
                                        className={`${styles.alertItem} ${alert.tone === "error" ? styles.error : alert.tone === "ok" ? styles.ok : ""}`}
                                    >
                                        <div className={styles.alertTitle}>{alert.title}</div>
                                        <div className={styles.alertDesc}>{alert.desc}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className={styles.footerStatus}>
                    <span>
                        <span className={`${styles.statusDot} ${payload?.degraded ? styles.warn : ""}`} />
                        Redis 快照 {payload?.degraded ? "降级" : "正常"}
                    </span>
                    <span>
                        <FaServer /> Blog {instances.filter((item) => item.role === "blog").length}
                    </span>
                    <span>
                        <FaNetworkWired /> Gateway {instances.filter((item) => item.role === "gateway").length}
                    </span>
                    <span>
                        <FaUsers /> 在线 {formatNumber(currentOnline)}
                    </span>
                    <span>
                        <FaTachometerAlt /> 采样 {history.length} 点
                    </span>
                </div>
            </div>

            <Modal visible={selectedRoute !== null} onClose={() => setSelectedRoute(null)} title="路由详情" size="large">
                {selectedRoute ? (
                    <div className={styles.routeDetail}>
                        <div className={styles.routeDetailPath}>
                            <span className={`${styles.method} ${methodClass(selectedRoute.method)}`}>
                                {selectedRoute.method || "GET"}
                            </span>
                            <code>{selectedRoute.route}</code>
                        </div>
                        <div className={styles.detailGrid}>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>请求数</span>
                                <strong>{formatNumber(selectedRoute.requests)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>错误数</span>
                                <strong>{formatNumber(selectedRoute.errors)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>错误率</span>
                                <strong className={selectedRoute.errorRate > 0.5 ? styles.errHigh : ""}>
                                    {selectedRoute.errorRate.toFixed(2)}%
                                </strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>当前 QPS</span>
                                <strong>{selectedRoute.recentQps.toFixed(2)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>平均 QPS</span>
                                <strong>{selectedRoute.avgQps.toFixed(2)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>平均耗时</span>
                                <strong>{formatMs(selectedRoute.avgLatencyMs)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>P95</span>
                                <strong>{selectedRoute.p95Ms === null ? "--" : formatMs(selectedRoute.p95Ms)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>P99</span>
                                <strong>{selectedRoute.p99Ms === null ? "--" : formatMs(selectedRoute.p99Ms)}</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>总耗时</span>
                                <strong>{selectedRoute.sum.toFixed(2)} s</strong>
                            </div>
                            <div className={styles.detailItem}>
                                <span className={styles.detailLabel}>最大桶</span>
                                <strong>{formatMs(selectedRoute.maxBucketMs)}</strong>
                            </div>
                        </div>

                        <div className={styles.detailSectionTitle}>耗时分布</div>
                        <div className={styles.bucketList}>
                            {selectedRoute.buckets.map((bucket, index) => {
                                const previous = index > 0 ? selectedRoute.buckets[index - 1] : null;
                                const count = Math.max(0, bucket.cumulative - (previous?.cumulative ?? 0));
                                const percent = selectedRoute.count > 0 ? (count / selectedRoute.count) * 100 : 0;
                                return (
                                    <div className={styles.bucketRow} key={bucket.le}>
                                        <span className={styles.bucketLabel}>≤ {bucket.le} ms</span>
                                        <div className={styles.bucketTrack}>
                                            <span className={styles.bucketBar} style={{ width: `${Math.min(100, percent)}%` }} />
                                        </div>
                                        <span className={styles.bucketValue}>
                                            {formatNumber(count)} · {percent.toFixed(1)}%
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : null}
            </Modal>
        </div>
    );
};

export default Metrics;
