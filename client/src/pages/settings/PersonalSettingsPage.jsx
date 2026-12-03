import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useOutletContext } from 'react-router'
import QueryState from '../../components/QueryState.jsx'
import { appearances, getAppearance, changeAppearance as switchAppearance } from '../../lib/appearance.js'
import { useMe, useUpdateMyName } from '../../lib/queries.js'
import { roleNames } from '../../lib/permissions.js'

function Preferences() {
  const [appearance, setAppearance] = useState(getAppearance)
  const [saved, setSaved] = useState(true)

  function changeAppearance(event) {
    const selection = event.target.value
    switchAppearance(selection, saved => {
      flushSync(() => {
        setAppearance(selection)
        setSaved(saved)
      })
    }, document.getElementById('appearance'))
  }

  return (
    <>
      <h1>Preferences</h1>
      <section className="settings-section" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <div className="settings-card">
          <div className="settings-row settings-pair">
            <div className="settings-row-main">
              <span id="appearance-label" className="settings-row-title">Color theme</span>
              <span id="appearance-description" className="settings-description">Choose how the app looks on this device.</span>
            </div>
            <div id="appearance" role="radiogroup" aria-labelledby="appearance-label" aria-describedby="appearance-description" className="appearance-slider" style={{ '--theme-index': appearances.indexOf(appearance) }}>
              <span className="appearance-slider-thumb" aria-hidden="true" />
              {appearances.map(theme => (
                <label key={theme} className="appearance-slider-option">
                  <input type="radio" name="appearance" value={theme} checked={appearance === theme} onChange={changeAppearance} />
                  <span>{theme[0].toUpperCase() + theme.slice(1)}</span>
                </label>
              ))}
            </div>
          </div>
          {!saved && <p className="settings-feedback muted" role="status">This browser could not save your theme.</p>}
        </div>
      </section>
    </>
  )
}

function NameForm({ user }) {
  const updateName = useUpdateMyName()
  const [name, setName] = useState(user.name)
  const unchanged = !name.trim() || name.trim() === user.name

  function save(event) {
    event.preventDefault()
    if (!unchanged && !updateName.isPending) updateName.mutate(name.trim())
  }

  return (
    <form className="settings-row settings-pair" onSubmit={save}>
      <div className="settings-row-main">
        <label htmlFor="profile-name" className="settings-row-title">Name</label>
        <span id="profile-name-description" className="settings-description">Your display name in the workspace.</span>
      </div>
      <div className="settings-inline">
        <input id="profile-name" className="input" value={name} maxLength={80} autoComplete="name"
          aria-describedby="profile-name-description" onChange={event => setName(event.target.value)} />
        <button type="submit" className="button" disabled={updateName.isPending || unchanged}>
          {updateName.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
      {updateName.isError && <p className="settings-feedback inline-error" role="alert">{updateName.error.message}</p>}
      {updateName.isSuccess && unchanged && <p className="settings-feedback muted" role="status">Name saved.</p>}
    </form>
  )
}

function Profile() {
  const me = useMe()

  return (
    <>
      <h1>Profile</h1>
      <section className="settings-section" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Account details</h2>
        <div className="settings-card">
          <QueryState query={me} label="your profile" skeleton="profile">
            {user => (
              <>
              <NameForm user={user} />
              <dl className="settings-profile">
                <div className="settings-row settings-pair">
                  <dt><strong>Email</strong><span className="settings-description">The email address on your account.</span></dt>
                  <dd>{user.email}</dd>
                </div>
                <div className="settings-row settings-pair">
                  <dt><strong>Role</strong><span className="settings-description">Your access level in this workspace.</span></dt>
                  <dd>{roleNames[user.role] ?? roleNames.MEMBER}</dd>
                </div>
              </dl>
              </>
            )}
          </QueryState>
        </div>
      </section>
    </>
  )
}

export default function PersonalSettingsPage() {
  const profile = useOutletContext()
  return profile ? <Profile /> : <Preferences />
}
