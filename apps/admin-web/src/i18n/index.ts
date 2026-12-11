import { ref } from 'vue'
import { ApiError } from '@codestrike/contracts/http'

export type Locale = 'en' | 'zh-CN'

export const LOCALE_STORAGE_KEY = 'codestrike.locale'

function readStoredLocale(): Locale {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_STORAGE_KEY) : null
    if (raw === 'zh-CN' || raw === 'en') return raw
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  return 'en'
}

function writeStoredLocale(next: Locale) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_STORAGE_KEY, next)
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

function syncDocumentLang(next: Locale) {
  try {
    if (typeof document !== 'undefined') document.documentElement.lang = next
  } catch {
    // Ignore when running outside a browser.
  }
}

export const locale = ref<Locale>(readStoredLocale())
syncDocumentLang(locale.value)

export function setLocale(next: Locale) {
  locale.value = next
  writeStoredLocale(next)
  syncDocumentLang(next)
}

export function toggleLocale() {
  setLocale(locale.value === 'en' ? 'zh-CN' : 'en')
}

const en = {
  'brand.subtitle': 'Administration',
  'nav.dashboard': 'Dashboard',
  'nav.competitions': 'Competitions',
  'nav.moderation': 'Moderation',
  'nav.skills': 'Skills',
  'route.dashboard': 'Dashboard',
  'route.competitions': 'Competition management',
  'route.moderation': 'Moderation queue',
  'route.skills': 'Skill catalog',
  'route.login': 'Administrator sign in',
  'shell.prototypeLabel': 'MOCK PROTOTYPE · PHASE 1',
  'shell.eyebrow': 'Campus Competition & Activity Community',
  'shell.signOut': 'Sign out',
  'shell.signedOut': 'Signed out.',
  'shell.adminDemo': 'Admin demo',
  'shell.switchLang': '中文',
  'shell.switchLangAria': 'Switch language to Chinese',

  'login.title': 'Administrator sign in',
  'login.username': 'Username',
  'login.password': 'Password',
  'login.submit': 'Sign in',

  'dashboard.refresh': 'Refresh dashboard',
  'dashboard.competitions': 'Competitions',
  'dashboard.publishedCompetitions': 'Published competitions',
  'dashboard.fictionalRecords': 'Fictional prototype records',
  'dashboard.pendingApplications': 'Pending applications',
  'dashboard.teamDecisionsSeparate': 'Team decisions remain separate',
  'dashboard.activeTeams': 'Active teams',
  'dashboard.mockStateOnly': 'Mock state only',
  'dashboard.moderationQueue': 'Moderation queue',
  'dashboard.reviewQueue': 'Review queue',
  'dashboard.revisionPlaceholders': 'Revision-aware placeholders',
  'dashboard.catalogSnapshot': 'CATALOG SNAPSHOT',
  'dashboard.competitionStatus': 'Competition status',
  'dashboard.openCatalog': 'Open catalog',
  'dashboard.colCompetition': 'Competition',
  'dashboard.colCategory': 'Category',
  'dashboard.colDeadlineStatus': 'Deadline status',
  'dashboard.deliveryBoundary': 'DELIVERY BOUNDARY',
  'dashboard.phase1Narrow': 'Phase 1 is intentionally narrow',
  'dashboard.phase1Copy': 'This administration shell uses MockTransport. It does not authenticate users, connect to MySQL or perform moderation decisions.',
  'dashboard.phase1Bullet1': 'REST prefix reserved at',
  'dashboard.phase1Bullet2': 'Application and membership stay distinct',
  'dashboard.phase1Bullet3': 'Recruitment states are modeled independently',

  'competitions.heading': 'Competition catalog',
  'competitions.reviewSubmissions': 'Review submissions',
  'competitions.create': 'Create competition',
  'competitions.searchPlaceholder': 'Search competition titles',
  'competitions.search': 'Search',
  'competitions.refresh': 'Refresh',
  'competitions.empty': 'No competitions found',
  'competitions.colCompetition': 'Competition',
  'competitions.colCategory': 'Category',
  'competitions.colDeadline': 'Registration deadline',
  'competitions.colPublication': 'Publication',
  'competitions.colActions': 'Actions',
  'competitions.published': 'Published',
  'competitions.draft': 'Draft',
  'competitions.viewEdit': 'View / edit',
  'competitions.delete': 'Delete',
  'competitions.deleteTitle': 'Delete competition',
  'competitions.deleteConfirm': 'Delete “{title}”?',
  'competitions.deleteCancel': 'Cancel',
  'competitions.deleted': 'Competition deleted.',
  'competitions.previous': 'Previous',
  'competitions.next': 'Next',
  'competitions.page': 'Page {page}',

  'editor.editTitle': 'Edit competition',
  'editor.createTitle': 'Create competition',
  'editor.title': 'Title',
  'editor.category': 'Category',
  'editor.maxTeamSize': 'Maximum team size',
  'editor.deadline': 'Registration deadline (local time)',
  'editor.deadlinePlaceholder': 'Select date and time',
  'editor.deadlineRequired': 'Choose a registration deadline.',
  'editor.description': 'Description',
  'editor.eligibility': 'Eligibility rules',
  'editor.sourceUrl': 'Official source URL',
  'editor.coverUrl': 'Cover image URL (optional)',
  'editor.publication': 'Publication',
  'editor.cancel': 'Cancel',
  'editor.saveChanges': 'Save changes',
  'editor.createSubmit': 'Create competition',
  'editor.saved': 'Competition saved.',
  'editor.created': 'Competition created.',

  'placeholder.description': 'Reserved for a later prototype increment',
  'placeholder.tag': 'No real business API is connected',

  'skills.heading': 'Skill catalog',
  'skills.refresh': 'Refresh',
  'skills.add': 'Add skill',
  'skills.empty': 'No skills in the catalog',
  'skills.colName': 'Skill name',
  'skills.colId': 'Skill ID',
  'skills.colActions': 'Actions',
  'skills.rename': 'Rename',
  'skills.addTitle': 'Add skill',
  'skills.renameTitle': 'Rename skill',
  'skills.nameLabel': 'Skill name',
  'skills.namePlaceholder': 'Enter a skill name',
  'skills.nameRequired': 'Enter a skill name.',
  'skills.nameTooLong': 'Skill names are limited to 100 characters.',
  'skills.cancel': 'Cancel',
  'skills.createSubmit': 'Create skill',
  'skills.renameSubmit': 'Save name',
  'skills.created': 'Skill created.',
  'skills.renamed': 'Skill renamed.',
  'skills.duplicateName': 'That skill name already exists.',

  'moderation.heading': 'Moderation queue',
  'moderation.refresh': 'Refresh',
  'moderation.queueGroupAria': 'Moderation queue type',
  'moderation.statusGroupAria': 'Revision status',
  'moderation.queueContent': 'Content',
  'moderation.queueCompetition': 'Competition submissions',
  'moderation.queueRecruitment': 'Recruitments',
  'moderation.empty': 'No revisions in this queue',
  'moderation.colKind': 'Kind',
  'moderation.colSummary': 'Summary',
  'moderation.colAuthorTarget': 'Author / target',
  'moderation.colStatus': 'Status',
  'moderation.colActions': 'Actions',
  'moderation.removed': 'Removed',
  'moderation.deleted': 'Deleted',
  'moderation.inspect': 'Inspect',
  'moderation.reviewTitle': 'Review {kind} revision',
  'moderation.reviewTitleDefault': 'Review revision',
  'moderation.revisionLabel': 'Revision',
  'moderation.targetLabel': 'Target',
  'moderation.recordedReason': 'Recorded reason: {reason}',
  'moderation.proposedHeading': 'Proposed revision',
  'moderation.effectiveHeading': 'Currently effective',
  'moderation.loadingImage': 'Loading image {index}…',
  'moderation.proposedImageAlt': 'Proposed image {index}',
  'moderation.effectiveImageAlt': 'Effective image {index}',
  'moderation.historyHeading': 'Revision history',
  'moderation.reasonRequiredLabel': 'Review reason (required for Reject or Remove)',
  'moderation.reasonOptionalLabel': 'Review reason (optional)',
  'moderation.reasonPlaceholder': 'Enter moderation notes or reason',
  'moderation.close': 'Close',
  'moderation.noActions': 'No further moderation actions are available for this revision.',
  'moderation.imagePostSummary': 'Image post ({count})',
  'moderation.postRevision': 'Post revision',
  'moderation.commentRevision': 'Comment revision',
  'moderation.competitionSubmission': 'Competition submission',
  'moderation.recruitmentRevision': 'Recruitment revision',
  'moderation.decidedApproved': '{kind} revision approved.',
  'moderation.decidedRejected': '{kind} revision rejected.',
  'moderation.decidedRemoved': '{kind} revision removed.',
  'moderation.skillCatalogUnavailable': 'Skill names could not be loaded; showing skill IDs.',
  'moderation.unknownSkill': 'Unknown skill',

  'field.author': 'Author',
  'field.text': 'Text',
  'field.links': 'Links',
  'field.competitionId': 'Competition ID',
  'field.likesFavorites': 'Likes / Favorites',
  'field.created': 'Created',
  'field.postId': 'Post ID',
  'field.parentComment': 'Parent comment',
  'field.title': 'Title',
  'field.category': 'Category',
  'field.maxTeamSize': 'Maximum team size',
  'field.registrationDeadline': 'Registration deadline',
  'field.description': 'Description',
  'field.eligibilityRules': 'Eligibility rules',
  'field.officialSourceUrl': 'Official source URL',
  'field.coverImageUrl': 'Cover image URL',
  'field.teamName': 'Team name',
  'field.summary': 'Summary',
  'field.capacity': 'Capacity',
  'field.skills': 'Skills',
  'field.publication': 'Publication',
  'field.recruitmentSwitch': 'Recruitment switch',
  'field.lifecycle': 'Lifecycle',
  'field.activeMembers': 'Active members',

  'error.401': 'Sign in required',
  'error.403': 'Not permitted',
  'error.404': 'Not found',
  'error.409': 'Conflict',
  'error.422': 'Check the details',
  'error.429': 'Too many requests',
  'error.429Hint': 'Too many attempts were made in a short time. Wait a moment, then try again.',
  'error.503': 'Service unavailable',
  'error.timeout': 'Request timed out',
  'error.network': 'Service unreachable',
  'error.generic': 'Unable to load the administration data.',
} as const

export type MessageKey = keyof typeof en

const zhCN: Record<MessageKey, string> = {
  'brand.subtitle': '管理后台',
  'nav.dashboard': '仪表盘',
  'nav.competitions': '竞赛管理',
  'nav.moderation': '内容审核',
  'nav.skills': '技能标签',
  'route.dashboard': '仪表盘',
  'route.competitions': '竞赛管理',
  'route.moderation': '审核队列',
  'route.skills': '技能目录',
  'route.login': '管理员登录',
  'shell.prototypeLabel': '模拟原型 · 第一阶段',
  'shell.eyebrow': '校园竞赛与活动社区',
  'shell.signOut': '退出登录',
  'shell.signedOut': '已退出登录。',
  'shell.adminDemo': '管理端演示',
  'shell.switchLang': 'EN',
  'shell.switchLangAria': 'Switch language to English',

  'login.title': '管理员登录',
  'login.username': '用户名',
  'login.password': '密码',
  'login.submit': '登录',

  'dashboard.refresh': '刷新仪表盘',
  'dashboard.competitions': '竞赛总数',
  'dashboard.publishedCompetitions': '已发布竞赛',
  'dashboard.fictionalRecords': '原型演示数据',
  'dashboard.pendingApplications': '待审核入队申请',
  'dashboard.teamDecisionsSeparate': '队伍审批独立处理',
  'dashboard.activeTeams': '活跃队伍',
  'dashboard.mockStateOnly': '仅模拟状态',
  'dashboard.moderationQueue': '待审核内容',
  'dashboard.reviewQueue': '查看审核队列',
  'dashboard.revisionPlaceholders': '版本感知占位数据',
  'dashboard.catalogSnapshot': '竞赛目录概览',
  'dashboard.competitionStatus': '竞赛状态',
  'dashboard.openCatalog': '打开竞赛目录',
  'dashboard.colCompetition': '竞赛名称',
  'dashboard.colCategory': '类别',
  'dashboard.colDeadlineStatus': '截止状态',
  'dashboard.deliveryBoundary': '交付边界',
  'dashboard.phase1Narrow': '第一阶段范围说明',
  'dashboard.phase1Copy': '当前管理端外壳使用 MockTransport，不执行真实鉴权、不连接 MySQL，也不提交真实审核决策。',
  'dashboard.phase1Bullet1': 'REST API 路径前缀预留为',
  'dashboard.phase1Bullet2': '入队申请与队伍成员关系保持解耦',
  'dashboard.phase1Bullet3': '招募状态独立建模管理',

  'competitions.heading': '竞赛目录',
  'competitions.reviewSubmissions': '审核竞赛投稿',
  'competitions.create': '新建竞赛',
  'competitions.searchPlaceholder': '按竞赛名称搜索',
  'competitions.search': '搜索',
  'competitions.refresh': '刷新',
  'competitions.empty': '暂无竞赛记录',
  'competitions.colCompetition': '竞赛名称',
  'competitions.colCategory': '类别',
  'competitions.colDeadline': '报名截止时间',
  'competitions.colPublication': '发布状态',
  'competitions.colActions': '操作',
  'competitions.published': '已发布',
  'competitions.draft': '草稿',
  'competitions.viewEdit': '查看 / 编辑',
  'competitions.delete': '删除',
  'competitions.deleteTitle': '删除竞赛',
  'competitions.deleteConfirm': '确认删除“{title}”吗？',
  'competitions.deleteCancel': '取消',
  'competitions.deleted': '竞赛已删除。',
  'competitions.previous': '上一页',
  'competitions.next': '下一页',
  'competitions.page': '第 {page} 页',

  'editor.editTitle': '编辑竞赛',
  'editor.createTitle': '新建竞赛',
  'editor.title': '竞赛名称',
  'editor.category': '竞赛类别',
  'editor.maxTeamSize': '队伍人数上限',
  'editor.deadline': '报名截止时间（本地时间）',
  'editor.deadlinePlaceholder': '选择日期和时间',
  'editor.deadlineRequired': '请选择报名截止时间。',
  'editor.description': '竞赛简介',
  'editor.eligibility': '参赛资格要求',
  'editor.sourceUrl': '官方来源链接',
  'editor.coverUrl': '封面图片链接（选填）',
  'editor.publication': '发布状态',
  'editor.cancel': '取消',
  'editor.saveChanges': '保存修改',
  'editor.createSubmit': '创建竞赛',
  'editor.saved': '竞赛已保存。',
  'editor.created': '竞赛已创建。',

  'placeholder.description': '预留给后续迭代版本',
  'placeholder.tag': '尚未连接真实业务接口',

  'skills.heading': '技能目录',
  'skills.refresh': '刷新',
  'skills.add': '新增技能',
  'skills.empty': '技能目录为空',
  'skills.colName': '技能名称',
  'skills.colId': '技能 ID',
  'skills.colActions': '操作',
  'skills.rename': '重命名',
  'skills.addTitle': '新增技能',
  'skills.renameTitle': '重命名技能',
  'skills.nameLabel': '技能名称',
  'skills.namePlaceholder': '请输入技能名称',
  'skills.nameRequired': '请输入技能名称。',
  'skills.nameTooLong': '技能名称不能超过 100 个字符。',
  'skills.cancel': '取消',
  'skills.createSubmit': '创建技能',
  'skills.renameSubmit': '保存名称',
  'skills.created': '技能已创建。',
  'skills.renamed': '技能已重命名。',
  'skills.duplicateName': '该技能名称已存在。',

  'moderation.heading': '审核队列',
  'moderation.refresh': '刷新',
  'moderation.queueGroupAria': '审核队列类型',
  'moderation.statusGroupAria': '版本审核状态',
  'moderation.queueContent': '社区内容',
  'moderation.queueCompetition': '竞赛投稿',
  'moderation.queueRecruitment': '队伍招募',
  'moderation.empty': '当前队列暂无待处理记录',
  'moderation.colKind': '类型',
  'moderation.colSummary': '内容摘要',
  'moderation.colAuthorTarget': '作者 / 目标',
  'moderation.colStatus': '状态',
  'moderation.colActions': '操作',
  'moderation.removed': '已下架',
  'moderation.deleted': '已删除',
  'moderation.inspect': '审核详情',
  'moderation.reviewTitle': '审核{kind}版本',
  'moderation.reviewTitleDefault': '审核版本',
  'moderation.revisionLabel': '版本 ID',
  'moderation.targetLabel': '目标 ID',
  'moderation.recordedReason': '已记录审核原因：{reason}',
  'moderation.proposedHeading': '待审版本内容',
  'moderation.effectiveHeading': '当前生效内容',
  'moderation.loadingImage': '正在加载图片 {index}…',
  'moderation.proposedImageAlt': '待审图片 {index}',
  'moderation.effectiveImageAlt': '当前生效图片 {index}',
  'moderation.historyHeading': '版本历史',
  'moderation.reasonRequiredLabel': '审核意见（驳回或下架时必填）',
  'moderation.reasonOptionalLabel': '审核意见（选填）',
  'moderation.reasonPlaceholder': '请输入审核说明或处理原因',
  'moderation.close': '关闭',
  'moderation.noActions': '该版本当前没有可执行的操作。',
  'moderation.imagePostSummary': '图片动态（{count} 张）',
  'moderation.postRevision': '帖子版本',
  'moderation.commentRevision': '评论版本',
  'moderation.competitionSubmission': '竞赛投稿',
  'moderation.recruitmentRevision': '招募版本',
  'moderation.decidedApproved': '{kind}版本已通过审核。',
  'moderation.decidedRejected': '{kind}版本已驳回。',
  'moderation.decidedRemoved': '{kind}内容已下架。',
  'moderation.skillCatalogUnavailable': '技能名称加载失败，当前显示技能 ID。',
  'moderation.unknownSkill': '未知技能',

  'field.author': '作者',
  'field.text': '正文内容',
  'field.links': '附带链接',
  'field.competitionId': '竞赛 ID',
  'field.likesFavorites': '点赞 / 收藏',
  'field.created': '创建时间',
  'field.postId': '所属帖子 ID',
  'field.parentComment': '父评论 ID',
  'field.title': '竞赛名称',
  'field.category': '类别',
  'field.maxTeamSize': '队伍人数上限',
  'field.registrationDeadline': '报名截止时间',
  'field.description': '竞赛简介',
  'field.eligibilityRules': '参赛资格要求',
  'field.officialSourceUrl': '官方来源链接',
  'field.coverImageUrl': '封面图片链接',
  'field.teamName': '队伍名称',
  'field.summary': '招募简介',
  'field.capacity': '队伍容量',
  'field.skills': '需求技能',
  'field.publication': '发布状态',
  'field.recruitmentSwitch': '招募开关',
  'field.lifecycle': '队伍状态',
  'field.activeMembers': '当前成员数',

  'error.401': '请先登录',
  'error.403': '无权操作',
  'error.404': '未找到资源',
  'error.409': '状态冲突',
  'error.422': '请检查输入信息',
  'error.429': '请求过于频繁',
  'error.429Hint': '短时间内操作次数过多，请稍等片刻后再试。',
  'error.503': '服务暂不可用',
  'error.timeout': '请求超时',
  'error.network': '无法连接服务',
  'error.generic': '无法加载管理端数据。',
}

const messages: Record<Locale, Record<MessageKey, string>> = {
  en,
  'zh-CN': zhCN,
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = messages[locale.value][key] ?? en[key]
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`,
  )
}

const STATUS_ZH: Record<string, string> = {
  BeforeDeadline: '报名进行中',
  AfterDeadline: '已过报名截止',
  Pending: '待审核',
  Approved: '已通过',
  Rejected: '已驳回',
  Superseded: '已覆盖',
  Withdrawn: '已撤回',
  Invalidated: '已失效',
  Private: '未公开',
  Published: '已发布',
  Delisted: '已下架',
  Open: '开放招募',
  Closed: '已关闭',
  Active: '活跃',
  Dissolved: '已解散',
}

const KIND_ZH: Record<string, string> = {
  Post: '帖子',
  Comment: '评论',
  Competition: '竞赛投稿',
  Recruitment: '队伍招募',
}

const ACTION_ZH: Record<string, string> = {
  Approve: '通过',
  Reject: '驳回',
  Remove: '下架',
}

const ERROR_CODE_ZH: Record<string, string> = {
  UNAUTHENTICATED: '登录已失效或未登录，请重新登录。',
  FORBIDDEN: '当前账号无权执行此操作。',
  INVALID_CREDENTIALS: '用户名或密码错误。',
  RATE_LIMITED: '操作过于频繁，请稍后再试。',
  NOT_FOUND: '未找到请求的记录。',
  SKILL_EXISTS: '该技能名称已存在。',
  ACTIVE_TEAMS: '该竞赛下仍有活跃队伍，无法删除。',
  INVALID_TEAM_LIMIT: '人数上限设置过小，会导致现有活跃队伍超出上限。',
  SUBMISSION_CLOSED: '该投稿已发布或关闭，无法继续修改。',
  INVALID_ACTION: '不支持对该类型内容执行此操作。',
  REMOVED: '该内容已被下架。',
  STALE_REVISION: '该版本已过期、已删除或已处理，请刷新后重试。',
  DATABASE_UNAVAILABLE: '数据库服务暂不可用。',
}

const CLIENT_ERROR_ZH: Record<string, string> = {
  'An administrator account is required.': '需要使用管理员账号登录。',
  'This action is unavailable for this revision.': '该版本当前不允许执行此操作。',
  'A reason is required for this action.': '执行此操作必须填写审核原因。',
}

export function tStatus(value: unknown): string {
  const raw = String(value ?? '')
  if (locale.value !== 'zh-CN') return raw
  return STATUS_ZH[raw] ?? raw
}

export function tKind(kind: string): string {
  if (locale.value !== 'zh-CN') return kind
  return KIND_ZH[kind] ?? kind
}

export function tAction(action: string): string {
  if (locale.value !== 'zh-CN') return action
  return ACTION_ZH[action] ?? action
}

export function formatLocaleDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString(locale.value === 'zh-CN' ? 'zh-CN' : undefined)
}

export function translateErrorDetail(error: unknown): string {
  if (error instanceof ApiError) {
    if (locale.value !== 'zh-CN') return error.message
    if (error.message && CLIENT_ERROR_ZH[error.message]) return CLIENT_ERROR_ZH[error.message]
    if (error.code && ERROR_CODE_ZH[error.code]) return ERROR_CODE_ZH[error.code]
    if (error.kind === 'timeout') return '服务器响应超时，请稍后重试。'
    if (error.kind === 'network') return '网络连接异常，请检查后端服务是否可达。'
    return error.message
  }
  if (error instanceof Error) {
    if (locale.value !== 'zh-CN') return error.message
    return CLIENT_ERROR_ZH[error.message] ?? error.message
  }
  return t('error.generic')
}
