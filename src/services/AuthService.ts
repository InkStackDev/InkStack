import http, { type HttpRequestConfig, type HttpResponse } from "../infra/Http.ts";

/**
 * 登录请求参数
 */
interface LoginParams {
    auth_id: string; // 账号/邮箱
    passwd: string; // 密码
}

/**
 * 登录响应数据
 *
 * 新认证体系不再返回 token；登录成功由服务端设置 HttpOnly SESSIONID。
 * 启用 TOTP 的账号会先返回 require_2fa/temp_token，需要再调用 /auth/2fa/verifications。
 */
interface LoginResponse {
    require_2fa?: boolean;
    temp_token?: string;
}

/**
 * 注册请求参数
 */
interface RegisterParams {
    account: string; // 账号
    email: string; // 邮箱
    passwd: string; // 原始密码（将被MD5加密）
    auth_code: string; // 邮件验证码
}

/**
 * 重置密码请求参数
 */
interface ForgetPasswordParams {
    email: string; // 邮箱
    passwd: string; // 新密码
    auth_code: string; // 验证码
}

/**
 * 发送验证码请求参数
 */
interface SendCodeParams {
    email: string; // 邮箱
    agent: string; // 用户代理
    type: "1" | "2" | "3" | "4" | "5"; // 操作类型：1 注册 2 登录 3 密码重置 4 更换邮箱 5 账号恢复
}

/**
 * 验证码操作类型常量
 */
const CodeType = {
    REGISTER: "1", // 注册
    LOGIN: "2", // 登录
    PASSWORD_RESET: "3", // 密码重置
    EMAIL_CHANGE: "4", // 更换邮箱
    RECOVERY: "5", // 账号恢复
} as const;

type CodeType = (typeof CodeType)[keyof typeof CodeType];

/**
 * 用户信息接口
 */
export interface UserInfo {
    data: boolean;
    code: string;
    id: number | string;
    account: string;
    email: string;
    name: string;
    role: number;
    create_time: number;
    is_deleted: number;
    update_time: number;
    login_time: number;
    status: number;
    following_count?: number;
    follower_count?: number;
    github_bound?: boolean;
    github_login?: string;
}

export interface GithubBindingStatus {
    github_bound: boolean;
    github_login: string;
}

export interface UserAdminListParams {
    page: number;
    size: number;
    role?: number;
    state?: number;
    days?: number;
}

export interface UserAdminListResponse {
    total: number;
    page: number;
    size: number;
    has_more: boolean;
    list: Array<{
        id: number | string;
        name: string;
        email: string;
        avatar?: string;
        role: number;
        state: number;
        create_time: number;
        login_time: number;
        article_count?: number;
        comment_count?: number;
    }>;
}

export interface CreateUserAdminParams {
    account: string;
    email: string;
    passwd: string;
    role: number;
    state: number;
}

export interface UpdateUserAdminParams {
    user_id: number | string;
    account?: string;
    email?: string;
    role?: number;
    state?: number;
    passwd?: string;
}

export interface AdminUserStatsResponse {
    total_users: number;
    active_users: number;
    new_users_30d: number;
    inactive_users: number;
}

/**
 * 认证服务类
 * 专门处理用户登录、注册等相关操作
 */
export class AuthService {
    /**
     * 用户登录
     * @param authId 账号/邮箱
     * @param password 原始密码
     * @returns 登录响应
     */
    static async login(authId: string, password: string) {
        const params: LoginParams = {
            auth_id: authId,
            passwd: password,
        };

        try {
            // 使用form-urlencoded格式发送登录请求
            const formData = new URLSearchParams();
            formData.append("auth_id", params.auth_id);
            formData.append("passwd", params.passwd);

            return http.post<LoginResponse>("/auth/sessions", formData.toString(), {
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            });
        } catch (error) {
            // 登录失败，抛出错误让调用方处理
            throw error;
        }
    }

    /**
     * 构建 GitHub OAuth 登录入口地址
     * 需要浏览器整页跳转（非 XHR），登录成功后由后端设置 Cookie 并回跳
     * @param redirect 登录成功后的站内回跳路径
     * @returns 入口地址（经前端同源代理，保证 SESSIONID Cookie 落在前端域）
     */
    static githubLoginUrl(redirect?: string): string {
        const params = new URLSearchParams();
        if (redirect && redirect.startsWith("/") && !redirect.startsWith("//")) {
            params.set("redirect", redirect);
        }
        const query = params.toString();
        return `/api/v1/auth/oauth/github${query ? `?${query}` : ""}`;
    }

    /**
     * 构建已登录用户绑定 GitHub 的入口地址
     * 与登录入口相同，需要整页跳转；绑定结果会通过 github_bind / github_bind_error 带回原页面
     */
    static githubBindUrl(redirect?: string): string {
        const params = new URLSearchParams();
        if (redirect && redirect.startsWith("/") && !redirect.startsWith("//")) {
            params.set("redirect", redirect);
        }
        const query = params.toString();
        return `/api/v1/auth/oauth/github/bind${query ? `?${query}` : ""}`;
    }

    /**
     * 解除当前账号的 GitHub 绑定
     */
    static async unbindGithub(): Promise<HttpResponse<GithubBindingStatus>> {
        return http.delete<GithubBindingStatus>("/auth/oauth/github/bind");
    }

    /**
     * 发送验证码
     * @param email 邮箱地址
     * @param type 操作类型
     * @returns 发送结果
     */
    static async sendVerificationCode(email: string, type: CodeType) {
        // 获取用户代理字符串
        const userAgent = navigator.userAgent || "Unknown";

        const params: SendCodeParams = {
            email,
            agent: userAgent,
            type,
        };

        // 使用form-urlencoded格式发送请求
        const formData = new URLSearchParams();
        formData.append("email", params.email);
        formData.append("agent", params.agent);
        formData.append("type", params.type);

        return http.postForm("/auth/verification-codes", formData);
    }

    /**
     * 注册验证码
     * @param email 邮箱地址
     * @returns 发送结果
     */
    static async sendRegisterCode(email: string) {
        return this.sendVerificationCode(email, CodeType.REGISTER);
    }

    /**
     * 登录验证码
     * @param email 邮箱地址
     * @returns 发送结果
     */
    static async sendLoginCode(email: string) {
        return this.sendVerificationCode(email, CodeType.LOGIN);
    }

    /**
     * 密码重置验证码
     * @param email 邮箱地址
     * @returns 发送结果
     */
    static async sendPasswordResetCode(email: string) {
        return this.sendVerificationCode(email, CodeType.PASSWORD_RESET);
    }

    /**
     * 更换邮箱验证码
     * @param email 新邮箱地址
     * @returns 发送结果
     */
    static async sendEmailChangeCode(email: string) {
        return this.sendVerificationCode(email, CodeType.EMAIL_CHANGE);
    }

    /**
     * 账号恢复验证码
     * @param email 邮箱地址
     * @returns 发送结果
     */
    static async sendRecoveryCode(email: string) {
        return this.sendVerificationCode(email, CodeType.RECOVERY);
    }

    /**
     * 用户注册
     * @param params 注册参数
     * @returns 注册响应
     */
    static async register(params: RegisterParams) {
        // 使用 POST /users 接口
        const registerParams = {
            account: params.account,
            email: params.email,
            passwd: params.passwd,
            auth_code: params.auth_code,
        };

        // 使用 form-urlencoded 格式发送请求
        const formData = new URLSearchParams();
        formData.append("account", registerParams.account);
        formData.append("email", registerParams.email);
        formData.append("passwd", registerParams.passwd);
        formData.append("auth_code", registerParams.auth_code);

        return http.postForm("/users", formData);
    }

    /**
     * 用户登出（仅登出当前设备）
     */
    static logout() {
        // 调用后端的登出接口
        return http.delete("/auth/sessions/current", { skipSessionInvalidation: true });
    }

    /**
     * 完成 TOTP 两步验证
     * @param tempToken 登录接口返回的临时凭证
     * @param code 动态验证码
     */
    static async verify2fa(tempToken: string, code: string) {
        return http.postForm("/auth/2fa/verifications", {
            temp_token: tempToken,
            code,
        });
    }

    /**
     * 使用恢复码完成两步验证
     * @param tempToken 登录接口返回的临时凭证
     * @param recoveryCode 一次性恢复码
     */
    static async verify2faRecovery(tempToken: string, recoveryCode: string) {
        return http.postForm("/auth/recovery-code-verifications", {
            temp_token: tempToken,
            recovery_code: recoveryCode,
        });
    }

    /**
     * 邮箱验证码恢复登录
     * @param email 邮箱
     * @param authCode 邮箱验证码
     */
    static async recoverWithEmail(email: string, authCode: string) {
        return http.postForm("/auth/email-recoveries", {
            email,
            auth_code: authCode,
        });
    }

    /**
     * 获取用户信息
     * @param userId 可选，用户ID。不传则获取当前用户信息
     * @param config 可选请求配置；启动探测时可跳过 1101 全局跳转
     * @returns 用户信息
     */
    static async getUserInfo(userId?: number | string, config?: HttpRequestConfig): Promise<HttpResponse<UserInfo>> {
        const url = userId ? `/users/${userId}` : "/users/me";
        return http.get<UserInfo>(url, config);
    }

    /**
     * 获取用户列表 (Admin)
     * @returns 用户ID列表
     */
    static async listUsers(): Promise<Array<number | string>> {
        const response = await http.get<{ ids: Array<number | string> }>("/users/ids");
        return response.data.ids;
    }

    static async listUsersAdmin(params: UserAdminListParams): Promise<UserAdminListResponse> {
        const response = await http.get<UserAdminListResponse>("/admin/users", { params, cacheTtl: 15_000 });
        return response.data;
    }

    /**
     * 管理员创建用户
     */
    static async createUserAdmin(params: CreateUserAdminParams) {
        const formData = new URLSearchParams();
        formData.append("account", params.account);
        formData.append("email", params.email);
        formData.append("passwd", params.passwd);
        formData.append("role", String(params.role));
        formData.append("state", String(params.state));

        return http.postForm("/admin/users", formData);
    }

    /**
     * 管理员删除用户
     */
    static async deleteUserAdmin(userId: number | string) {
        return http.delete(`/admin/users/${userId}`);
    }

    /**
     * 管理员更新用户信息
     */
    static async updateUserAdmin(params: UpdateUserAdminParams) {
        const formData = new URLSearchParams();
        formData.append("user_id", String(params.user_id));
        if (params.account) {
            formData.append("account", params.account);
        }
        if (params.email) {
            formData.append("email", params.email);
        }
        if (params.role !== undefined) {
            formData.append("role", String(params.role));
        }
        if (params.state !== undefined) {
            formData.append("state", String(params.state));
        }
        if (params.passwd) {
            formData.append("passwd", params.passwd);
        }

        return http.patch(`/admin/users/${params.user_id}`, formData.toString(), {
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
            },
        });
    }

    /**
     * 管理员获取用户统计数据
     */
    static async getAdminUserStats(): Promise<AdminUserStatsResponse> {
        const response = await http.get<AdminUserStatsResponse>("/admin/users/stats", { cacheTtl: 15_000 });
        return response.data;
    }

    /**
     * 管理员获取用户详情
     */
    static async getUserAdminDetail(userId: number | string) {
        const response = await http.get(`/admin/users/${userId}`);
        return response.data;
    }

    /**
     * 检查用户是否存在
     * @param authId 邮箱或账号
     * @returns 是否存在
     */
    static async checkUserExists(authId: string): Promise<boolean> {
        const response = await http.get<{ is_exists: string }>(`/users/exists?auth_id=${authId}`);
        return response.data.is_exists === "1";
    }

    /**
     * 更新用户资料
     * - 改基本信息 (name/bio/website)：直接更新，无需 old_passwd
     * - 改密码 (passwd)：必须同时传 old_passwd，后端校验通过后才生效
     *
     * @param name 新昵称 (可选)
     * @param passwd 新密码 (可选，至少6位)
     * @param bio 座右铭 (可选)
     * @param website 个人网站 (可选)
     * @param oldPasswd 当前密码 (改密码时必传)
     * @param github GitHub 主页 (可选)
     */
    static async updateUserProfile(
        name?: string,
        passwd?: string,
        bio?: string,
        website?: string,
        oldPasswd?: string,
        avatar?: string,
        github?: string,
    ) {
        const formData = new URLSearchParams();
        if (name) {
            formData.append("name", name);
        }
        if (passwd) {
            formData.append("passwd", passwd);
        }
        if (bio !== undefined) {
            formData.append("bio", bio);
        }
        if (website !== undefined) {
            formData.append("website", website);
        }
        if (oldPasswd) {
            formData.append("old_passwd", oldPasswd);
        }
        if (avatar) {
            formData.append("avatar", avatar);
        }
        if (github !== undefined) {
            formData.append("github", github);
        }

        return http.patch("/users/me", formData.toString(), {
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
        });
    }

    /**
     * 批量查询用户
     * @param userIds 用户ID列表
     * @returns 用户信息列表
     */
    static async queryUsersBatch(
        userIds: Array<number | string>,
    ): Promise<Array<{ id: number | string; name: string; avatar?: string }>> {
        const idsStr = userIds.join(",");
        const response = await http.get<Array<{ id: number | string; name: string; avatar?: string }>>(`/users?user_ids=${idsStr}`);
        return response.data;
    }

    /**
     * 忘记密码重置 - 使用邮箱、新密码和验证码直接重置
     * @param email 邮箱地址
     * @param newPassword 新密码
     * @param authCode 验证码
     * @returns 重置结果
     */
    static async forgetPassword(email: string, newPassword: string, authCode: string) {
        const params: ForgetPasswordParams = {
            email,
            passwd: newPassword,
            auth_code: authCode,
        };

        // 使用form-urlencoded格式发送请求
        const formData = new URLSearchParams();
        formData.append("email", params.email);
        formData.append("passwd", params.passwd);
        formData.append("auth_code", params.auth_code);

        return http.postForm("/auth/password-resets", formData);
    }

    /**
     * 获取用户统计数据
     */
    static async getUserStats(userId?: number | string): Promise<UserStats> {
        const url = userId ? `/users/${userId}/stats` : "/users/me/stats";
        const response = await http.get<UserStats>(url);
        return response.data;
    }

    /**
     * 获取 AI 接口配置
     */
    static async getAchievements(): Promise<AchievementData> {
        const response = await http.get<AchievementData>("/users/me/achievements");
        return response.data;
    }

    static async getAiConfig(): Promise<AiConfig | null> {
        const response = await http.get<AiConfig | null>("/users/me/ai-config");
        return response.data ?? null;
    }

    /**
     * 保存 AI 接口配置
     */
    static async saveAiConfig(config: AiConfigParams): Promise<void> {
        await http.put("/users/me/ai-config", config);
    }
}

export interface AiConfigParams {
    type: "openai" | "claude" | "glm";
    /** 实际服务商；custom 表示兼容/中转服务 */
    provider?: "openai" | "anthropic" | "zhipu" | "custom";
    /** 上游 API 的接口类型 */
    response_type?: "responses" | "chat_completions" | "messages";
    url: string;
    api_key: string;
    model?: string;
    /** 推理档位（dsh reasoningEffort），留空用模型默认 */
    reasoning_effort?: string;
    max_tokens?: number;
}

export interface AiConfig {
    type: "openai" | "claude" | "glm";
    provider?: "openai" | "anthropic" | "zhipu" | "custom";
    response_type?: "responses" | "chat_completions" | "messages";
    url: string;
    api_key: string;
    model: string;
    reasoning_effort?: string;
    max_tokens: number;
}

export interface UserStats {
    total_articles: number;
    published_articles: number;
    private_articles: number;
    total_views: number;
    total_likes: number;
    total_comments: number;
    total_tags: number;
    total_organizations: number;
}

export interface AchievementBadge {
    id: string;
    name: string;
    desc: string;
    icon: string;
    color: string;
    unlocked: boolean;
    progress?: string;
}

export interface AchievementStats {
    total_contributions: number;
    published_articles: number;
    total_likes: number;
    unlocked_badges: number;
    total_badges: number;
}

export interface AchievementData {
    stats: AchievementStats;
    badges: AchievementBadge[];
    heatmap: number[][];
}

export default AuthService;
