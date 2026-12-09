// Your rules for Ask Leeway: added, changed and removed, at most
// CHAT_RULES_MAX of them, and a refusal shown where it happened.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CHAT_RULES_MAX } from '../../../../server/src/domain/chat/limits'
import type { Settings } from '../../api/client'
import { failing, fakeServer, renderSignedIn, settings, type Handlers } from '../../test/fake'
import { ChatRulesSection } from './ChatRules'

const withRules = (chatRules: string[]): Settings => ({
  ...settings,
  ai: { ...settings.ai, chatRules },
})

/** get_settings and set_chat_rules, keeping the rules as the server does. */
function rulesHandlers(initial: Settings): Handlers {
  let current = initial
  return {
    get_settings: () => current,
    set_chat_rules: ({ rules }) => {
      current = withRules(rules as string[])
      return { rules }
    },
  }
}

const list = () => screen.getByRole('list', { name: 'Your rules' })

describe('Your rules for Ask Leeway', () => {
  it('adds a rule, clearing the field for the next', async () => {
    const server = fakeServer(rulesHandlers(settings))
    renderSignedIn(<ChatRulesSection />)
    expect(screen.queryByRole('list', { name: 'Your rules' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    const field = screen.getByRole('textbox', { name: 'Add a rule' })
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
    await user.type(field, '  Call me Dave {Enter}')
    expect(server.actions('set_chat_rules')).toEqual([{ rules: ['Call me Dave'] }])
    expect(await within(list()).findByText('Call me Dave')).toBeVisible()
    expect(field).toHaveValue('')
  })

  it('changes a rule in place, or leaves it on Cancel', async () => {
    const start = withRules(['Call me Dave', 'Keep it short'])
    const server = fakeServer(rulesHandlers(start))
    renderSignedIn(<ChatRulesSection />, { settings: start })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Edit Keep it short' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(server.actions('set_chat_rules')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Edit Keep it short' }))
    const field = screen.getByRole('textbox', { name: 'Change rule 2' })
    await user.clear(field)
    await user.type(field, 'Keep it under 80 words')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(server.actions('set_chat_rules')).toEqual([
      { rules: ['Call me Dave', 'Keep it under 80 words'] },
    ])
    expect(await within(list()).findByText('Keep it under 80 words')).toBeVisible()
    expect(screen.queryByRole('textbox', { name: 'Change rule 2' })).not.toBeInTheDocument()
  })

  it('removes a rule', async () => {
    const start = withRules(['Call me Dave', 'Keep it short'])
    const server = fakeServer(rulesHandlers(start))
    renderSignedIn(<ChatRulesSection />, { settings: start })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Remove Call me Dave' }))
    expect(server.actions('set_chat_rules')).toEqual([{ rules: ['Keep it short'] }])
    await waitFor(() => expect(within(list()).queryByText('Call me Dave')).not.toBeInTheDocument())
  })

  it('stops offering to add once full', () => {
    const full = withRules(Array.from({ length: CHAT_RULES_MAX }, (_, i) => `Rule ${i + 1}`))
    fakeServer(rulesHandlers(full))
    renderSignedIn(<ChatRulesSection />, { settings: full })
    expect(screen.queryByRole('textbox', { name: 'Add a rule' })).not.toBeInTheDocument()
    expect(screen.getByText(/most rules Ask Leeway keeps/)).toBeVisible()
  })

  it('says why a rule was refused', async () => {
    fakeServer(rulesHandlers(settings), {
      '/api/actions/set_chat_rules': failing('Keep a rule to 200 characters.'),
    })
    renderSignedIn(<ChatRulesSection />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Add a rule' }), 'Too long{Enter}')
    expect(await screen.findByText('Keep a rule to 200 characters.')).toBeVisible()
  })
})
