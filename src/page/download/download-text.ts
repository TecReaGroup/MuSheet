import type { ReactNode } from 'react';
import { defineText } from '@/shared/i18n/text';

export const DOWNLOAD_TEXT = defineText({
  'zh-CN': {
    title: '下载 MuSheet',
    subtitle: '在平板和手机上随时打开乐谱',
    version: (version: string) => `版本 ${version}`,
    download: '下载',
    webApp: '网页应用',
    installGuide: '安装教程',
    iosTitle: '在 iPhone 和 iPad 上安装',
    iosDescription: '添加到主屏幕后，可以像普通应用一样全屏打开',
    // `site` is the clickable server address; a step is an array when it embeds it.
    iosSteps: (site: ReactNode): ReactNode[] => [
      ['用 Safari 打开 ', site],
      '点击工具栏中的分享按钮',
      '在菜单中选择「添加到主屏幕」',
      '点击右上角的「添加」，然后从主屏幕打开',
    ],
    windowsTitle: '在 Windows 上安装',
    windowsDescription: '安装后会出现在开始菜单，在独立窗口中打开',
    windowsSteps: (site: ReactNode): ReactNode[] => [
      ['用 Edge 或 Chrome 打开 ', site],
      '点击地址栏右侧的安装图标',
      '或在浏览器菜单中选择「应用」→「安装 MuSheet」',
      '点击「安装」，之后从开始菜单打开',
    ],
    unavailable: '暂时没有可下载的版本',
    installHint: '安装时若提示未知来源，请在系统设置中允许浏览器安装应用',
  },
  en: {
    title: 'Get MuSheet',
    subtitle: 'Open your scores anytime on tablet and phone',
    version: (version: string) => `Version ${version}`,
    download: 'Download',
    webApp: 'Web app',
    installGuide: 'Guide',
    iosTitle: 'Install on iPhone and iPad',
    iosDescription: 'Once on your Home Screen, it opens full screen like any other app',
    iosSteps: (site: ReactNode): ReactNode[] => [
      ['Open ', site, ' in Safari'],
      'Tap the Share button in the toolbar',
      'Choose "Add to Home Screen" from the menu',
      'Tap "Add", then open it from your Home Screen',
    ],
    windowsTitle: 'Install on Windows',
    windowsDescription: 'Once installed, it is in the Start menu and opens in its own window',
    windowsSteps: (site: ReactNode): ReactNode[] => [
      ['Open ', site, ' in Edge or Chrome'],
      'Click the install icon at the right of the address bar',
      'Or open the browser menu and choose "Apps" → "Install MuSheet"',
      'Click "Install", then open it from the Start menu',
    ],
    unavailable: 'No version is available to download yet',
    installHint: 'If Android blocks the install from an unknown source, allow your browser to install apps in system settings',
  },
});
