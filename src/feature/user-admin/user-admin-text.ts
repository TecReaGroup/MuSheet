import { PASSWORD_MIN_LENGTH } from '@contract/api';
import { defineText } from '@/shared/i18n/text';

export const USER_ADMIN_TEXT = defineText({
  'zh-CN': {
    title: '账号管理',
    newUser: '新建账号',
    noUsers: '还没有其他账号',
    username: '用户名',
    password: '初始密码',
    newPassword: '新密码',
    passwordHint: `至少 ${PASSWORD_MIN_LENGTH} 位`,
    create: '创建',
    resetPassword: '重置密码',
    resetTitle: (account: string) => `重置 ${account} 的密码`,
    deleteUser: '删除账号',
    deleted: (account: string) => `已删除账号 ${account}`,
    confirmDelete: (account: string) => `删除账号 ${account}？`,
    deleteCost: '该账号将无法再登录',
  },
  en: {
    title: 'Accounts',
    newUser: 'New account',
    noUsers: 'No other accounts yet',
    username: 'Username',
    password: 'Initial password',
    newPassword: 'New password',
    passwordHint: `At least ${PASSWORD_MIN_LENGTH} characters.`,
    create: 'Create',
    resetPassword: 'Reset password',
    resetTitle: (account: string) => `Reset password for ${account}`,
    deleteUser: 'Delete account',
    deleted: (account: string) => `Deleted account ${account}`,
    confirmDelete: (account: string) => `Delete account ${account}?`,
    deleteCost: 'This account will no longer be able to log in',
  },
});
