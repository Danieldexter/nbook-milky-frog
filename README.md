# 奶蛙书房 · Milky Frog Study

NeuroBook 的暖色书房主题。书架右上角的奶蛙捧着一本书，会眨眼，也会在鼠标靠近时抬眼。进入工作台，台灯和书堆留在欢迎页右下角，打开章节后，正文落在暖象牙色纸面上。

![奶蛙书房在 NeuroBook 工作台中的实机画面](docs/workbench.png)

## 安装

1. 在 [Releases](https://github.com/Danieldexter/nbook-milky-frog/releases/latest) 下载安装包 `milky-frog-1.0.1.zip` 并解压。
2. 打开 NeuroBook 的「设置 → 插件 → 安装」，选择解压后的 `milky-frog` 文件夹。
3. 重启 NeuroBook，在「设置 → 外观 → 主题」中选择「奶蛙书房」。

1.0.1 已在 NeuroBook 0.19.2 上验证。书房使用淡抹茶色的「已打开」徽章，最近写到的摘要保留链接文字。窄屏欢迎页把插画放在文字末尾，可以随页面一起滚动。

## 开发

配色与布局见 `theme.css`，主题声明见 `package.json`。修改 `source/browser.js` 后，在仓库根目录运行 `bun source/build.ts` 重新生成浏览器入口。
