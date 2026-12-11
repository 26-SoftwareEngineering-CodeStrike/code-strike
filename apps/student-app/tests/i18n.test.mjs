import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import {
  LOCALE_STORAGE_KEY,
  getWeekdays,
  locale,
  setLocale,
  t,
  tFeedback,
  tNotificationCategory,
  tNotificationEvent,
  tNotificationMessage,
  tPlannerType,
  tRole,
  tStatus,
  toggleLocale,
} from '../src/i18n/index.ts'
import { toStatePanel } from '../src/api/error-presentation.ts'

test('student i18n defaults to English and toggles cleanly to Simplified Chinese with persistence', () => {
  const storage = new Map()
  globalThis.uni = {
    getStorageSync: (key) => storage.get(key),
    setStorageSync: (key, value) => storage.set(key, value),
  }

  try {
    setLocale('en')
    assert.equal(locale.value, 'en')
    assert.equal(t('index.title'), 'Discover')
    assert.equal(t('common.switchLang'), '中文')
    assert.equal(tStatus('Pending'), 'Pending')
    assert.equal(tRole('Captain', true), 'CAPTAIN')
    assert.equal(tPlannerType('TimedPlan'), 'Plan')
    assert.equal(getWeekdays()[0], 'Monday')

    toggleLocale()
    assert.equal(locale.value, 'zh-CN')
    assert.equal(storage.get(LOCALE_STORAGE_KEY), 'zh-CN')
    assert.equal(t('index.title'), '发现')
    assert.equal(t('common.switchLang'), 'EN')
    assert.equal(tStatus('Pending'), '待审核')
    assert.equal(tStatus('BeforeDeadline'), '报名进行中')
    assert.equal(tRole('Captain', true), '队长')
    assert.equal(tPlannerType('TimedPlan'), '计划')
    assert.equal(getWeekdays()[0], '星期一')
    assert.equal(tNotificationCategory('Admission'), '入队审批')
    assert.equal(tNotificationEvent('NewApplication', 'New team application'), '新的入队申请')
    assert.equal(
      tNotificationMessage('NewApplication', 'A new application awaits review.'),
      '有一条新的入队申请等待你审批。',
    )
    assert.equal(
      tFeedback('Created 3 occurrence(s); skipped 1 duplicate occurrence(s).'),
      '已创建 3 次课程日程，跳过 1 条重复日程。',
    )

    const apiError = new ApiError('Invalid username or password.', {
      kind: 'http',
      status: 401,
      code: 'INVALID_CREDENTIALS',
    })
    assert.deepEqual(toStatePanel(apiError), {
      title: '请先登录',
      message: '用户名或密码错误。',
    })

    toggleLocale()
    assert.equal(locale.value, 'en')
    assert.deepEqual(toStatePanel(apiError), {
      title: 'Sign in required',
      message: 'Invalid username or password.',
    })
  } finally {
    setLocale('en')
    delete globalThis.uni
  }
})
