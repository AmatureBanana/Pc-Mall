# 认证、个人资料与会话安全

所有认证与账户接口均为同源 JSON，严格基于服务端 Session + CSRF，不使用 JWT、客户端身份存储或客户端角色声明。

## 接口一览

| 方法与路径 | 权限与行为 |
| --- | --- |
| `GET /api/auth/csrf` | 匿名可用；返回 `{token, headerName, parameterName}`，令牌存 Session |
| `POST /api/auth/register` | 匿名 + CSRF；`{username, password, confirmPassword, nickname?}`；`201` 仅建 `ACTIVE/USER` 且不自动登录；大小写重名 `409 USERNAME_TAKEN` |
| `POST /api/auth/login` | 匿名 + CSRF；`{username, password}`；`200` 返回本人摘要；错误/不存在/禁用统一 `401 INVALID_CREDENTIALS`；触发限流 `429 LOGIN_RATE_LIMITED` |
| `GET /api/auth/me` | 已认证；返回当前 Session 对应账户摘要（忽略/拒绝客户端 `user_id`） |
| `POST /api/auth/logout` | CSRF；`200` 使当前 Session 失效并清理 Cookie，重复退出幂等 |
| `GET /api/account/profile` | 已认证；返回本人 `id`、`username`、`nickname`、`role`（不含密码哈希、凭据版本或会话凭据） |
| `POST /api/account/profile` | 已认证 + CSRF；仅接受 `{nickname}`，更新本人昵称 |
| `POST /api/account/password` | 已认证 + CSRF；`{oldPassword, newPassword, confirmPassword}`；改密成功并立即失效旧会话要求重新登录；旧密码错误 `400 CURRENT_PASSWORD_INCORRECT` |
| `GET /api/admin/overview` | `ADMIN`；返回后台管理导航模块概览 |

## 字段校验与密码策略

- **用户名**：4～20 位 ASCII 字母、数字或下划线，应用与 MySQL 唯一约束均不区分大小写。
- **昵称**：最多 30 个 Unicode 码点（汉字与 emoji 各计 1），空串或全空白回退为用户名。
- **密码**：8～64 个 Unicode 字符且 UTF-8 编码至多 72 字节，拒绝未配对代理字符；使用 Spring Security 受管 BCrypt（默认 cost 10）。
- 任意未知字段（包括 `role`、`user_id`）、非字符串或非法格式统一返回 `400 INVALID_INPUT`。

## 会话、CSRF、改密失效与路由权限

- **Session 保护**：空闲 2 小时失效；仅 Cookie 跟踪（禁止 URL 重写）；`HttpOnly=true`、`SameSite=Lax`，本机 HTTP `Secure=false`、HTTPS 部署通过 `SESSION_COOKIE_SECURE=true` 开启。登录时显式执行 Session ID 轮换、CSRF 令牌废弃与 `SecurityContext` 保存；响应附 `Cache-Control: no-store`。
- **实时状态与凭据版本校验**：`account.credential_version` 初始为 0。每次已认证请求均经 `AccountSessionFilter` 重查账户 `ACTIVE` 状态与 `credential_version`；修改密码或管理员禁用/启用账户时均在行锁事务内递增 `credential_version`，使该账户其他旧会话在下一次请求进入业务前立即失效（无需分布式 Session 扫描表）。认证数据库不可用时返回 `503`，不放行。
- **权限边界**：
  - 公开匿名读：`GET /api/products/**`、`GET /api/diy/quote`、`GET /api/auth/csrf`
  - 公开匿名写（须 CSRF）：`POST /api/auth/register`、`POST /api/auth/login`、`POST /api/compatibility/check`、`POST /api/recommendations`
  - 已认证：`USER` / `ADMIN` 可访问 `/api/account/**`、`/api/cart/**`、`/api/orders/**`（未登录 `401`，缺/无效 CSRF `403 CSRF_INVALID`）
  - 管理员专用：`/api/admin/**` 仅 `ADMIN`（普通用户 `403`）；其余未匹配路径默认拒绝。

## 登录限流与初始管理员引导

- **登录限流**：默认 `5` 次 / `15m` 窗口 / 锁定 `15m`（可通过 `LOGIN_MAX_FAILURES`、`LOGIN_FAILURE_WINDOW`、`LOGIN_LOCK_DURATION` 调整），按归一化用户名与实际连接 IP（忽略 `X-Forwarded-For`）分别独立计数；并发预留额度防绕过；内存活动键上限 `LOGIN_MAX_KEYS`（默认 `10000`，最小 `2`），满容返回 `429`，已受限键直接拒绝不消耗新槽位。
- **初始管理员**：无默认密码，仅通过受控环境变量 `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` 成对初始化（`./scripts/start-with-admin.ps1` 以隐藏输入注入子进程）。数据库行锁串行检查：库中已有任意 `ADMIN` 时不再新建或重置；目标用户名已存在普通 `USER` 时拒绝提权并中止启动。
