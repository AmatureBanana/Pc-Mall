# 开发、部署与验收指南

## 环境前置

面向 Windows PowerShell 7（`pwsh`）：
- **JDK 21**（配置 `JAVA_HOME`）、**Node.js 22.12+**、**MySQL 8.0**（复用本机安装目录，不修改系统服务）、**Python 3**（离线性能数据核验）与 **桌面 Edge**（Playwright 默认使用本机 `msedge`）。
- 构建工具与核心版本由仓库锁文件固定：Maven Wrapper `3.9.11`、Spring Boot `3.5.16`、MyBatis Starter `3.0.5`、Vue `3.5.44`、Element Plus `2.14.7`、Vite `8.3.5`、Playwright `1.64.1`。

## 本地隔离数据库

```powershell
# 启动或首次初始化隔离 MySQL（默认监听 127.0.0.1:33307）
./scripts/local-db.ps1 start -MySqlHome '<MySQL 8.0 安装目录>'

# 停止实例
./scripts/local-db.ps1 stop
```

首次启动会自动创建 `pc_mall_demo` 与 `pc_mall_test` 两个最小权限库/账户，并将随机凭据写入被 Git 忽略的 `.local/env.ps1`；复测时可在独立目录复制仓库并传 `-Port 33318`。

## 启动与部署

### 1. 前后端分离开发（推荐日常开发）

```powershell
# 终端 1：后端（自动加载 .local/env.ps1）
./scripts/dev-backend.ps1

# 终端 2：前端（首次或锁文件更新时先执行 npm ci）
cd frontend
npm run dev
```

访问 `http://127.0.0.1:5173`（Vite 将 `/api` 代理到 `127.0.0.1:8080`）。数据库不可用或 Flyway 迁移失败时后端直接报错退出，无内存库回退。

### 2. 同源单 JAR 打包与演示部署

停止占用 Vite 或旧 JAR 的进程后，在仓库根目录执行：

```powershell
$env:MAVEN_USER_HOME = "$PWD\.local\maven-user"   # 可选：隔离 Maven 缓存
./scripts/package.ps1                             # 打包 frontend/dist 进同源 JAR（跳过测试）
./scripts/start-with-admin.ps1 -Username demo_admin
```

- `start-with-admin.ps1` 通过隐藏输入读取初始管理员密码（8～64 字符、UTF-8 ≤ 72 字节）；库中已有管理员时保留原账户。
- 访问 `http://127.0.0.1:8080`；重启已打包服务时可直接运行 `. ./.local/env.ps1; java -jar target/pc-mall-0.1.0.jar`。

## 环境变量契约

| 环境变量 | 说明 |
| --- | --- |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | 演示库连接（如 `jdbc:mysql://127.0.0.1:33307/pc_mall_demo`），无默认值 |
| `TEST_DB_URL` / `TEST_DB_USERNAME` / `TEST_DB_PASSWORD` | 专用测试库连接，schema 与账户必须为 `pc_mall_test` |
| `PORT` | 后端回环端口，默认 `8080` |
| `SESSION_COOKIE_SECURE` | 本机 HTTP 默认 `false`，HTTPS 设为 `true`（Cookie 始终 `HttpOnly`、`SameSite=Lax`） |
| `ADMIN_BOOTSTRAP_USERNAME` / `ADMIN_BOOTSTRAP_PASSWORD` | 首次初始化管理员凭据，成对注入进程环境，不入库 |
| `BROWSER_BASE_URL` / `BROWSER_ADMIN_USERNAME` / `BROWSER_ADMIN_PASSWORD` | 单独运行需认证的 Playwright 用例时指定 |
| `LOGIN_MAX_FAILURES` / `LOGIN_MAX_KEYS` / `LOGIN_FAILURE_WINDOW` / `LOGIN_LOCK_DURATION` | 登录限流，默认 `5` / `10000` / `15m` / `15m` |

> **测试库保护红线**：`test` profile 启动前执行数据源守卫，拒绝非 `pc_mall_test` 的 schema/账户、非法 JDBC 参数及 Flyway/Hikari 身份覆盖，杜绝误连演示库。

## 数据库迁移边界

Flyway 禁止修改已执行的历史迁移，所有结构与数据变更须新增版本文件：

| 运行配置 | 加载迁移 | 初始商品规模 |
| --- | --- | --- |
| 默认演示（`application.yml`） | `db/migration`（V1～V31、V37、V45）+ `db/catalog`（V32～V36、V38～V44） | 八类 574 件在售商品 |
| 常规测试（`application-test.yml`） | 仅 `db/migration` | 13 件基础在售夹具 |
| 性能压测（`PerformanceAcceptanceIT`） | 常规测试 + 临时 `performance-acceptance-v1` | 125 件（结束自动清理） |

## 测试与验收

### 全量自动化验收

确保本地 MySQL 已启动且 `18081` 端口空闲、无旧 JAR 进程占用：

```powershell
./scripts/test.ps1
```

串行执行：真实 MySQL 后端测试 → Vue/TypeScript 类型检查 → 同源 JAR 打包 → Edge 端到端 Playwright 测试（产物位于 `target/surefire-reports` 与 `frontend/test-results`）。

### 定向开发循环与离线数据核验

```powershell
. ./.local/env.ps1
./mvnw.cmd -Dtest=MixedOrderTest test                    # 单类后端测试
cd frontend; npm run typecheck; npm test -- --grep 'diy' # 前端类型检查与定向用例

# 离线性能包与压测专项
python scripts/performance-data.py --verify
python scripts/performance-amd-data.py --verify
python scripts/verify-performance-acceptance-data.py
./mvnw.cmd '-Dtest=PerformanceAcceptanceIT' test
```

## 五条核心演示路径

1. **游客浏览与搜索**：进入「内存」搜索 `KF560C36BBE2-16`，核对详情 SKU、单根规格、性能评分、价格与库存；刷新直达详情，搜索不存在关键词确认空态。
2. **游客 DIY 与登录恢复**：注册普通用户保持未登录，在 `/#diy` 配齐 `INTEL-I5-14600K`、`ASUS-TUF-B760M-PLUS-WIFI`、`KINGSTON-KF560C36BBE2-16`、`SAMSUNG-MZ-V9P1T0BW`、`CORSAIR-CP-9020295`、`DEEPCOOL-CC560`、`DEEPCOOL-AK400` 并选核显；核心通过后点「转入购物车」，登录后自动重验并整组入车。
3. **三场景推荐加购**：分别在办公/游戏/创作入口输入 `20000.00` 元，对比评分与明细，导入 DIY 复验后整组入车，确认标注「来源：智能推荐」。
4. **混合下单、支付与后台履约**：同买家购物车保留两组完整配置加一件 `CORSAIR-CP-9020295` 单品，勾选「结算订单」并模拟支付；管理员在 `/#admin/orders` 查单并「完成交易」；后台改价或下架商品后，买家订单快照不变。
5. **主动取消与超时释放**：同 SKU 创建两笔待支付单，主动取消第一单核对 `USER` 原因与库存释放；第二单超过 30 分钟截止并经每分钟扫描后核对 `TIMEOUT` 取消与库存恢复。

## 业务契约索引

- [商品目录与结构化参数](catalog.md) · [性能评分、全商品标签与数据来源](performance-and-sources.md)
- [DIY 工作区与统一兼容检测](diy-and-compatibility.md) · [三场景预算推荐](scenario-recommendation.md)
- [购物车与预结算契约](cart.md) · [订单、支付、取消与超时契约](orders.md)
- [认证、个人资料与会话安全](authentication.md) · [管理后台与库存预占契约](administration.md)
