import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '@codestrike/contracts/http'
import {
  locale,
  setLocale,
  t,
  tAction,
  tKind,
  tStatus,
  toggleLocale,
} from '../src/i18n/index.ts'
import { toElementFeedback } from '../src/api/error-feedback.ts'

test('admin i18n defaults to English and translates UI, enums and errors in zh-CN', () => {
  try {
    setLocale('en')
    assert.equal(locale.value, 'en')
    assert.equal(t('nav.dashboard'), 'Dashboard')
    assert.equal(t('shell.switchLang'), '中文')
    assert.equal(tStatus('BeforeDeadline'), 'BeforeDeadline')
    assert.equal(tKind('Recruitment'), 'Recruitment')
    assert.equal(tAction('Approve'), 'Approve')

    toggleLocale()
    assert.equal(locale.value, 'zh-CN')
    assert.equal(t('nav.dashboard'), '仪表盘')
    assert.equal(t('shell.switchLang'), 'EN')
    assert.equal(tStatus('BeforeDeadline'), '报名进行中')
    assert.equal(tStatus('Pending'), '待审核')
    assert.equal(tStatus('Superseded'), '已覆盖')
    assert.equal(tKind('Recruitment'), '队伍招募')
    assert.equal(tAction('Approve'), '通过')
    assert.equal(t('competitions.page', { page: 2 }), '第 2 页')

    const conflict = new ApiError('A competition with active teams cannot be deleted.', {
      kind: 'http',
      status: 409,
      code: 'ACTIVE_TEAMS',
    })
    assert.deepEqual(toElementFeedback(conflict), {
      type: 'error',
      message: '状态冲突：该竞赛下仍有活跃队伍，无法删除。',
    })

    toggleLocale()
    assert.equal(locale.value, 'en')
    assert.deepEqual(toElementFeedback(conflict), {
      type: 'error',
      message: 'Conflict. A competition with active teams cannot be deleted.',
    })
  } finally {
    setLocale('en')
  }
})
