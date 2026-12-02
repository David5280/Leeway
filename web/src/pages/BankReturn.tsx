// /plaid/return: where a bank that signs in on its own site (Chase among
// them) sends the owner back, to finish linking or reconnecting there.
//
// Plaid's window has to open again with the same token and the address the
// bank sent back to. On a phone this page often opens in the browser rather
// than the installed app, which keeps its own storage, so the token comes
// from the server (resume_bank_login) once the owner is signed in here. The
// window left open in the app closes itself when the owner goes back to it
// (PlaidWindow.tsx).
//
// With ?hosted, it picks up a sign-in on Plaid's hosted page instead, kept on
// this device because iOS closed the Home Screen app while the owner was in
// Safari (pendingHostedLogin.ts).

import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Output } from '../api/client'
import { useAction } from '../api/hooks'
import { AddBank } from '../components/bank/AddBank'
import { keptHostedLogin } from '../components/bank/pendingHostedLogin'
import { ReconnectButton, type ResumedLogin } from '../components/bank/ReconnectButton'
import { ErrorNote, Loading } from '../components/ui'
import { Frame } from './Connect'
import { settingsPath } from './settings/paths'

type PendingLogin = Output<'resume_bank_login'>

/** Plaid adds this to the address when a bank sends the owner back. */
const RETURN_PARAM = 'oauth_state_id'

/** Marks a hosted sign-in to pick up (pendingHostedLogin.ts). */
const HOSTED_PARAM = 'hosted'

export function BankReturn() {
  // Read once: Plaid needs the address exactly as the bank sent it.
  const [returnedTo] = useState(() => window.location.href)
  const params = new URL(returnedTo).searchParams
  return params.has(HOSTED_PARAM) ? (
    <HostedReturn />
  ) : (
    <BankSentBack returnedTo={returnedTo} fromBank={params.has(RETURN_PARAM)} />
  )
}

/** Picks up a sign-in on Plaid's hosted page that iOS cut off by closing the app. */
function HostedReturn() {
  // Read once: finishing it forgets it, and this page should then say it is done.
  const [kept] = useState(keptHostedLogin)
  if (!kept) return <NothingToFinish />
  const resume = { token: kept.token, hostedUrl: kept.hostedUrl }
  return kept.connectionId ? (
    <Reconnecting connectionId={kept.connectionId} bank={null} resume={resume} />
  ) : (
    <Linking resume={resume} />
  )
}

function BankSentBack({ returnedTo, fromBank }: { returnedTo: string; fromBank: boolean }) {
  const login = usePendingLogin(fromBank)

  if (!fromBank || login.session === null) return <NothingToFinish />
  if (login.session === undefined) {
    return (
      <Frame>
        {login.error ? <ErrorNote error={login.error} /> : <Loading label="Finishing sign-in" />}
      </Frame>
    )
  }
  const resume = { token: login.session.linkToken, receivedRedirectUri: returnedTo }
  const { connectionId, institutionName } = login.session
  return connectionId ? (
    <Reconnecting connectionId={connectionId} bank={institutionName} resume={resume} />
  ) : (
    <Linking resume={resume} />
  )
}

/**
 * The sign-in waiting on this page, kept as first read: finishing it clears
 * it on the server, and this page should then say it is done, not that
 * nothing was waiting. Undefined while it loads.
 */
function usePendingLogin(enabled: boolean) {
  // Asked once: asking again on focus would take over a fresh window opened by Try again.
  const pending = useAction('resume_bank_login', undefined, {
    enabled,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const [session, setSession] = useState<PendingLogin | undefined>(undefined)
  // Set while rendering, once, as React advises for state that follows a value.
  if (session === undefined && pending.isSuccess) setSession(pending.data)
  return { session, error: pending.error }
}

/** Reconnecting a login Leeway has, in Plaid's update mode: no new Plaid connection. */
function Reconnecting({
  connectionId,
  bank: name,
  resume,
}: {
  connectionId: string
  bank: string | null
  resume: ResumedLogin
}) {
  const [state, setState] = useState<'open' | 'done' | 'stopped'>('open')
  const bank = name ?? 'Your bank'
  const opening = name ? `Finishing your ${name} sign-in` : 'Finishing your bank sign-in'
  // A hosted sign-in is picked up in the app itself, so there is nowhere to go back to.
  const inApp = resume.hostedUrl !== undefined
  const wrapUp = inApp
    ? 'Picking up where you left off.'
    : 'Plaid opens here to wrap up. Nothing else to do.'
  if (state === 'done') {
    return (
      <Frame>
        <h1>{bank} is reconnected</h1>
        {!inApp && <GoBackNote />}
        <BanksLink />
      </Frame>
    )
  }
  return (
    <Frame>
      <h1>{state === 'open' ? opening : "The sign-in didn't finish"}</h1>
      <p className="muted">
        {state === 'open'
          ? wrapUp
          : 'Nothing changed. Try again here, or later from Settings, Banks.'}
      </p>
      <ReconnectButton
        connectionId={connectionId}
        resume={resume}
        label="Try again"
        className="btn primary"
        onDone={() => setState('done')}
        onExit={() => setState('stopped')}
      />
    </Frame>
  )
}

/** Linking a new bank, with the same check for a bank already connected as Settings has. */
function Linking({ resume }: { resume: ResumedLogin }) {
  const connections = useAction('list_connections')
  const [done, setDone] = useState(false)
  return (
    <Frame>
      <h1>{done ? 'Your bank is connected' : 'Connect your bank'}</h1>
      {done && resume.hostedUrl === undefined && <GoBackNote />}
      {connections.data ? (
        <AddBank connections={connections.data} resume={resume} onDone={() => setDone(true)} />
      ) : (
        <ErrorNote error={connections.error} />
      )}
      <BanksLink />
    </Frame>
  )
}

function GoBackNote() {
  return <p>If you started in the Leeway app, go back to it now. It catches up on its own.</p>
}

function NothingToFinish() {
  return (
    <Frame>
      <h1>Nothing to finish</h1>
      <p>This bank sign-in already finished, or it timed out. Your banks are in Settings.</p>
      <BanksLink />
    </Frame>
  )
}

function BanksLink() {
  return (
    <Link to={settingsPath('banks')} className="btn">
      Open Banks
    </Link>
  )
}
