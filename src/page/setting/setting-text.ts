import { defineText } from '@/shared/i18n/text';

export type SettingSectionKey = 'account' | 'general' | 'appearance' | 'server' | 'about';

interface SettingText {
  setting: string;
  section: Record<SettingSectionKey, string>;
  theme: string;
  themeLight: string;
  themeDark: string;
  interfaceLanguage: string;
  drawingInput: string;
  drawingInputPen: string;
  drawingInputFinger: string;
  twoPageView: string;
  twoPageViewDescription: string;
  partName: string;
  partNameDescription: string;
  partNamePlaceholder: string;
  addPartName: string;
  removePartName: (name: string) => string;
  confirmRemovePartName: (name: string) => string;
  removePartNameCost: string;
  partNameExists: string;
  logout: string;
  logoutAction: string;
  version: (version: string) => string;
  tagline: string;
}

export const SETTING_TEXT = defineText<SettingText>({
  'zh-CN': {
    setting: '设置',
    section: { account: '账号', general: '通用', appearance: '外观', server: '服务器', about: '关于' },
    theme: '主题',
    themeLight: '浅色',
    themeDark: '深色',
    interfaceLanguage: '界面语言',
    drawingInput: '书写',
    drawingInputPen: '触控笔',
    drawingInputFinger: '手指',
    twoPageView: '双页显示',
    twoPageViewDescription: '横屏时并排显示两页',
    partName: '声部',
    partNameDescription: '导入乐谱时可选的声部，所有成员共用这份列表',
    partNamePlaceholder: '新声部名称',
    addPartName: '添加',
    removePartName: name => `删除声部「${name}」`,
    confirmRemovePartName: name => `删除声部「${name}」？`,
    removePartNameCost: '所有成员导入时都不能再选它，已有乐谱里的该声部不受影响',
    partNameExists: '已有同名声部',
    logout: '退出登录',
    logoutAction: '退出',
    version: version => `版本 ${version}`,
    tagline: '为乐手打造的数字乐谱阅读器',
  },
  en: {
    setting: 'Settings',
    section: { account: 'Account', general: 'General', appearance: 'Appearance', server: 'Server', about: 'About' },
    theme: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    interfaceLanguage: 'Language',
    drawingInput: 'Draw',
    drawingInputPen: 'Pen',
    drawingInputFinger: 'Finger',
    twoPageView: 'Two-page view',
    twoPageViewDescription: 'Shows two pages side by side in landscape.',
    partName: 'Parts',
    partNameDescription: 'Parts to choose from when importing scores. Everyone shares this list.',
    partNamePlaceholder: 'New part name',
    addPartName: 'Add',
    removePartName: name => `Remove the "${name}" part`,
    confirmRemovePartName: name => `Remove the "${name}" part?`,
    removePartNameCost: 'No one can pick it when importing anymore; existing scores keep this part',
    partNameExists: 'A part with this name already exists',
    logout: 'Log out',
    logoutAction: 'Log out',
    version: version => `Version ${version}`,
    tagline: 'A digital sheet music reader built for musicians',
  },
});
