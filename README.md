# 敲敲木鱼

可爱手绘风格的敲木鱼项目，同时包含网页版游戏和 Windows 半透明桌宠。

## 网页版

仓库根目录的 `index.html` 是可直接静态托管的单页版本：

- 点击木鱼或按空格键敲击
- 支持音效开关与重新开始
- 所有图片、样式和脚本均内嵌在单个 HTML 文件中

在线访问：<https://conely1026.github.io/woodfish-game/>

## Windows 桌宠

`desktop-pet/` 是 React、Vite 和 Electron 实现的 Windows 桌宠：

- 半透明、置顶并支持拖动和缩放
- 木鱼、逗猫、钓鱼三套默认预设
- 可替换主体与动作图片，并调整位置、旋转和缩放
- 支持保存三套自定义组合
- 顶栏可折叠，透明区域启用鼠标穿透

开发和打包命令请查看 [`desktop-pet/README.md`](desktop-pet/README.md)。Windows 可执行文件建议通过 GitHub Releases 发布，不直接提交到仓库。
