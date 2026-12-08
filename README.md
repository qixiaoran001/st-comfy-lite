# st-comfy-lite · SillyTavern 极简段落插图（直连电脑 ComfyUI）

专为**手机端 SillyTavern（含 Termux）+ 局域网电脑 ComfyUI + 外部轻量大模型 API** 设计的轻量扩展：
- 电脑端保留你的全部工作流设置（模型、LoRA、步数、CFG、采样器、负面词），手机端绝不篡改，只注入 `"%prompt%"` 与随机 `"%seed%"`；
- **默认完全由你主动点击**：AI 回复完不会偷偷调用外部模型，你想给哪一楼配图，点一下消息底部的 **「✨ 分析本楼，生成 2~3 个插图按钮」**（或消息菜单调色盘图标），才会调用外部轻量模型清洗正文并插入段落生图按钮；
- 哪段想画点哪段，不点不跑显卡，生成图片压缩后保存在本地，不写进聊天上下文。

---

## 一、首次上传到 GitHub（浏览器拖文件即可）

1. 打开 [github.com](https://github.com/) 注册并登录账号；
2. 右上角点 `+` → **New repository**（新建仓库），仓库名填 `st-comfy-lite`，权限选 **Public**（公开），点绿色 **Create repository**；
3. 点页面中间蓝色文字 **uploading an existing file**；
4. 把电脑里 `st-comfy-lite` 文件夹里的全部文件（`manifest.json`、`index.js`、`style.css`、`capability-contract.json`、`README.md`）全选拖进虚线框，点底部绿色 **Commit changes**。

---

## 二、手机端 SillyTavern 一键安装

1. 打开手机 SillyTavern 右上角菜单 → **扩展（Extensions）** → **安装扩展（Install Extension）**；
2. 粘贴你的 GitHub 仓库网址（形如 `https://github.com/你的用户名/st-comfy-lite`）并确认，等待提示安装成功后刷新页面。

---

## 三、如何更新到最新版

1. 打开你自己的 GitHub 仓库主页，点右上角 **Add file → Upload files**；
2. 把电脑里更新后的 `st-comfy-lite` 文件全选拖进去覆盖上传，点页面底部绿色 **Commit changes**；
3. 打开手机 SillyTavern → **扩展（Extensions）** → 找到 `st-comfy-lite` 旁边的 **更新（Update）** 按钮点一下，等提示更新完成后刷新网页即可。

---

## 四、首次配置 4 步

1. **轻量大模型 API**：填入 OpenAI 兼容接口地址与 API Key（默认开启「酒馆后端转发」防止手机浏览器跨域拦截），点 **「拉取模型列表」** 自动选择模型（或手填模型名），也可点 **「测试连接」** 验证通路；
2. **建立角色形象库**：点 **「读取当前角色世界书」** → 勾选需要生图的角色条目 → 点 **「一键提取所选角色形象」**，支持手动微调别名和外貌并实时显示提取日志；
3. **电脑 ComfyUI 对接**：填入电脑局域网地址（例如 `http://192.168.x.x:8188`），先点 **「测试电脑 ComfyUI 连接」** 确认手机已连上电脑，再导入你的 API 格式工作流 `.json`（正面文本为 `"%prompt%"`、随机种子为 `"%seed%"`）；
4. **开始使用**：平时读正文不触发任何额外请求；想给哪一楼配图时，点该楼下方的 **「✨ 分析本楼，生成 2~3 个插图按钮」**，等段落间弹出按钮后想看哪段点哪段即可。
