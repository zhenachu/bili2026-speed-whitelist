# Bilibili 智能倍速播放器 (白名单版)

> 一个 Tampermonkey 用户脚本：**Bilibili 视频自动 1.25 倍速播放**，白名单里的 UP 主保持原速。

## ✨ 特性

- 🎯 **自动 1.25x 倍速** —— 打开任意 B 站视频页自动生效
- 🎁 **白名单原速** —— 加入白名单的 UP 主保持 1.0x 原速播放
- 🧠 **精准识别 UP 主** —— 直接读取页面数据，不受评论区/侧栏推荐干扰
- 🎨 **原生 UI 风格** —— 白名单按钮和 B 站原生控件同一水平线，同款设计语言
- 🔒 **速度守卫** —— 6 秒守卫窗口防止 B 站自身"速度记忆"覆盖设置
- 📤 **导入 / 导出** —— 白名单支持 JSON 备份和跨设备迁移
- 🔀 **播放器控制栏按钮** —— 一键把当前 UP 加入 / 移出白名单
- 🌐 **番剧支持** —— `bangumi/play` 页面同样生效

## 📸 效果

未加白名单的 UP：白色圆圈加号图标，视频自动 1.25 倍速

已加白名单的 UP：白色圆圈对勾图标 + 右下角小绿点，视频保持 1.0 原速

按钮固定位置在播放器控制栏「1080P 画质」左侧。

## 🚀 安装

### 前置

浏览器需要安装 [Tampermonkey](https://www.tampermonkey.net/) 扩展。

### 一键安装

点击下面链接（`raw.githubusercontent.com` 的原始文件），Tampermonkey 会自动识别：

👉 **[点此安装](https://raw.githubusercontent.com/zhenachu/bili2026-speed-whitelist/main/bilibili-speed-whitelist.user.js)**

### 手动安装

1. 复制 [`bilibili-speed-whitelist.user.js`](./bilibili-speed-whitelist.user.js) 的全部内容
2. 打开 Tampermonkey 仪表盘 → 添加新脚本
3. 粘贴并保存

## 🎮 使用

### 播放器控制栏

打开 B 站视频页，播放器控制栏「1080P」左侧会出现一个白色加号圆按钮：

- 点击 = 把当前 UP 加入白名单，视频立刻恢复 1.0x
- 加入后图标变成对勾 + 小绿点
- 再点一次 = 移出白名单，视频立刻恢复 1.25x

### Tampermonkey 菜单（浏览器工具栏点油猴图标）

- 📋 **查看白名单** —— 列出所有已加入白名单的 UP
- 🗑️ **清空白名单**
- 🔀 **移除某个 UP** —— 按序号移除
- ⚡ **切换开关** —— 临时启用 / 禁用整个脚本
- 📤 **导出白名单** —— 复制 JSON 到剪贴板
- 📥 **导入白名单** —— 从剪贴板或粘贴导入，支持并集合并

## 🔄 跨设备同步白名单

### 方案 1：坚果云 WebDAV（推荐）

Tampermonkey 官方的「云同步」除了 Google Drive / Dropbox / OneDrive，**还支持 WebDAV**，坚果云正好免费提供 WebDAV，国内速度稳定。

**步骤：**

1. 注册 [坚果云](https://www.jianguoyun.com/) → 网页版右上角头像 → **账户信息** → **安全选项**
2. 找到「**第三方应用管理**」 → **添加应用** → 记下生成的**应用密码**
3. Tampermonkey 图标 → **实用工具** → **云同步** → 选 **WebDAV** → 填：
   - **URL**: `https://dav.jianguoyun.com/dav/`
   - **用户名**: 你的坚果云邮箱
   - **密码**: 上面生成的**应用密码**（不是登录密码）
4. 保存 → 点「上传」
5. 换台设备装同一个脚本 → 同样配置 → 点「下载」

**优点**：
- 官方支持，稳定
- 国内速度好，免费额度够用
- 一次配置，自动同步整个 Tampermonkey（所有脚本 + 白名单存储）

**注意**：WebDAV 同步的是**整个 Tampermonkey**，不只是这一个脚本 —— 换设备后其他脚本也会一起同步过来。

### 方案 2：手动 JSON 导入 / 导出（简单粗暴）

用脚本菜单里的「📤 导出白名单」→ 复制 JSON → 通过微信文件传输助手 / 邮件 / 网盘 / 记事本任意方式传到另一台设备 → 「📥 导入白名单」→ 粘贴。

**优点**：
- 不依赖任何第三方服务
- 应急场景无脑好用（换电脑、备份到本地）
- 导入时可选「合并（并集）」或「覆盖」

### 方案 3：GitHub Gist（Geek 向）

如果你有 GitHub 账号，可以：
- 建一个 secret gist 存白名单 JSON
- 脚本改造后加 `GM_xmlhttpRequest` + gist API 自动同步

本仓库脚本没内置此方案，需要自己动手改。

## 💾 数据存放位置

脚本用的是 Tampermonkey 的 `GM_setValue` / `GM_getValue` API，实际落盘位置：

- **Chrome**：`%LOCALAPPDATA%\Google\Chrome\User Data\Default\Local Extension Settings\<Tampermonkey扩展ID>\`
- **可视化**：Tampermonkey 仪表盘 → 找到本脚本 → 编辑 → 顶部切到「**存储**」标签 → 能看到 JSON，key 是 `bilibili_smart_player_config`

存储结构：

```json
{
  "enabled": true,
  "whitelist": [
    { "id": "12345678", "name": "示例UP主" }
  ]
}
```

## ⚙️ 配置

如果需要改默认倍速（比如从 1.25 改成 1.5），编辑脚本顶部：

```js
const CONFIG = {
    TARGET_SPEED: 1.25,   // ← 改这里
    ...
};
```

## 🐛 已知问题 / 注意事项

- **6 秒守卫窗口**：视频加载后前 6 秒内脚本会自动抢速度，防止 B 站自身速度记忆覆盖。6 秒后你手动调速（1.5x / 2x）不会被抢回，这是设计如此
- **控制台红字**：如果控制台看到 `inspector.js` 的 `InvalidStateError`，那是**其他浏览器扩展**在拦截 XHR，跟本脚本无关，可忽略
- **旧版数据迁移**：从 v2 老版本（`blacklist` 字段）升级会自动迁移到 `whitelist`，一次性无感

## 📜 许可

MIT License

## 🤝 贡献

欢迎 Issue 和 PR。改动前建议先开 Issue 讨论。
