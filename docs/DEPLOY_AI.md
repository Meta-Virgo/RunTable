# 部署 AI 功能到 Supabase Edge Functions

为了保护推理 API 密钥并强制校验 VIP 权限、请求体积与速率限制，RunTable 通过 Supabase Edge Function（`ask-ai`）转发所有 AI 请求，绝不在前端浏览器包中注入上游推理密钥。

## 前置准备

请确保已安装 Supabase CLI（参考 [Supabase CLI 文档](https://supabase.com/docs/guides/cli)），或直接通过 `npx supabase` / `.\scripts\deploy_supabase.ps1` 运行。

## 步骤 1: 登录并链接项目

```bash
supabase login
supabase link --project-ref <您的项目ID>
```

## 步骤 2: 配置服务端推理密钥与网关

`ask-ai` 默认请求 DeepSeek 官方接口（`https://api.deepseek.com/chat/completions`，默认模型 `deepseek-chat`），同时支持通过 `AI_API_URL` / `AI_API_KEY` 无缝切换至 OpenAI 兼容推理网关（例如 Monocanto 统一网关 `https://api.monocanto.com/v1/chat/completions`）：

```bash
# 方案 A：接入统一推理网关（推荐）
supabase secrets set \
  AI_API_URL=https://api.monocanto.com/v1/chat/completions \
  AI_API_KEY=<您的业务限额子令牌> \
  DEEPSEEK_MODEL=deepseek-chat \
  APP_ORIGIN=https://trpgtool.monocanto.com

# 方案 B：直连 DeepSeek 官方 API
supabase secrets set \
  DEEPSEEK_API_KEY=<您的DeepSeek密钥> \
  DEEPSEEK_MODEL=deepseek-chat \
  APP_ORIGIN=https://trpgtool.monocanto.com
```

本地开发与一键部署脚本可将上述变量保存在被 Git 忽略的 `supabase/.env.local` 中（参考 `supabase/.env.example`）。

## 步骤 3: 部署 Edge Function

```bash
supabase functions deploy ask-ai --no-verify-jwt
```

> 说明：`ask-ai` 在函数内部显式校验 `Authorization` JWT 与 `profiles.is_vip`，因此可搭配 `--no-verify-jwt` 避免网关层预检冲突；也可以直接运行 `.\scripts\deploy_supabase.ps1` 一次性完成迁移与全部 3 个 Edge Functions（`ask-ai`、`livekit-token`、`music-proxy`）部署。

## 内置安全护栏

- **鉴权与权限**：必须携带有效登录用户 JWT，且 `profiles.is_vip = true`（未登录返回 `401`，非 VIP 返回 `403`）。
- **请求限制**：仅允许 `POST`；`messages` 数组上限 `20` 条、总字符数上限 `12,000` 字符（超限返回 `400`）。
- **速率与超时**：单用户每分钟最多 `10` 次请求（超限返回 `429` + `Retry-After`）；上游请求超时 `30s`（`AbortSignal.timeout(30_000)`），准确透传 `401`/`403`/`429`/`502` 状态码。
- **CORS 校验**：仅允许 `https://trpgtool.monocanto.com`、本地 `localhost`/`127.0.0.1` 开发端口及 `APP_ORIGIN` 中显式配置的域名；生产环境拒绝缺失 `Origin` 头的非浏览器直连请求（本地调试可通过 `ALLOW_EMPTY_ORIGIN=true` 放行）。
