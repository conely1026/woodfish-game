# 敲敲木鱼 Windows 桌宠

基于 React、Vite 和 Electron 的半透明 Windows 桌宠。

## 本地开发

需要 Node.js 和 pnpm。

```powershell
pnpm install
pnpm dev
```

## 构建网页资源

```powershell
pnpm build:web
```

## 生成 Windows 便携版

```powershell
pnpm build:portable
```

输出文件位于 `release/`。该目录已被 Git 忽略，正式版本请上传到 GitHub Releases。

## 数据存储

- 计数、文案、缩放比例和界面偏好保存在本机应用数据中。
- 自定义图片和预设也只保存在当前 Windows 用户的数据目录中。
- 更换设备或 Windows 用户后，不会自动同步这些数据。
