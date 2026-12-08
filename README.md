# st-comfy-lite · SillyTavern 极简段落插图（直连电脑 ComfyUI）

专为**手机端 SillyTavern（含 Termux）+ 局域网电脑 ComfyUI + 外部轻量大模型 API** 设计的轻量扩展：
- 电脑端保留你的全部工作流设置（模型、LoRA、步数、CFG、采样器、负面词），手机端绝不篡改，只注入 `"%prompt%"` 与随机 `"%seed%"`；
- AI 回复结束后自动用轻量大模型清洗正文、识别出场角色并匹配角色形象库，在对应段落下方插入 2~3 个「生成插图」按钮；
- 哪段想画点哪段，不点不跑显卡，生成图片压缩后保存在本地，不写进聊天上下文。

---

## 一、零命令上传到 GitHub（直接浏览器拖文件即可）

1. 打开 [github.com](https://github.com/) 注册并登录账号；
2. 右上角点 `+` → **New repository**（新建仓库）：
   - Repository name 填 `st-comfy-lite`；
   - 选择 **Public**（公开，SillyTavern 才能免登录拉取）；
   - 点绿色 **Create repository**；
3. 在新页面中间找到蓝色文字 **uploading an existing file**（上传已有文件）点进去；
4. 把电脑里 `st-comfy-lite` 文件夹里的全部文件（`manifest.json`、`index.js`、`style.css`、`capability-contract.json`、`README.md`）全选拖进虚线框，等待上传完成后，点页面底部的绿色 **Commit changes** 按钮即可。

> **隐私提示**：不要把包含你真实 API Key 或个人隐私内容的配置文件上传到公开仓库；Key 和网址都在安装好后于手机 SillyTavern 设置面板里填写。

---

## 二、手机端 SillyTavern 一键安装

1. 复制你刚刚建好的 GitHub 仓库主页网址（形如 `https://github.com/你的用户名/st-comfy-lite`）；
2. 打开手机 SillyTavern 右上角菜单 → **扩展（Extensions）** → **安装扩展（Install Extension）**；
3. 粘贴仓库网址并确认，等待提示安装成功并刷新页面即可。

---

## 三、首次配置 4 步

1. **轻量大模型 API**：填入 OpenAI 兼容接口地址、API Key 和模型名（两套系统提示词已预置针对 Z-Image / 自然语言写实模型的指令，可按需微调）；
2. **电脑 ComfyUI 对接**：填入电脑局域网地址（例如 `http://192.168.x.x:8188`，传输默认选「酒馆后端转发」防止手机浏览器跨域报错），再导入你导出好的 API 格式工作流 `.json`（确保工作流中正面提示词为 `"%prompt%"`、随机种子为 `"%seed%"`）；
3. **建立角色形象库**：点 **「读取当前角色世界书」** → 勾选需要生图的角色设定条目 → 点 **「一键提取角色形象」**，生成后可手动检查、微调别名和外貌描述并保存；
4. **开始使用**：回到聊天页，AI 回复后会在对应段落下方自动出现 2~3 个插图按钮；也可以点某条消息旁的魔棒图标手动重新分析插图位。
