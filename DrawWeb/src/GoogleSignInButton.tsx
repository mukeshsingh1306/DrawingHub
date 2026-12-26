import { useEffect, useRef, useState } from 'react'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleIdentity {
  accounts: {
    id: {
      initialize(options: {
        client_id: string
        callback: (response: GoogleCredentialResponse) => void
      }): void
      renderButton(
        element: HTMLElement,
        options: { theme: 'outline'; size: 'large'; text: 'continue_with'; width: number },
      ): void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentity
  }
}

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

export function GoogleSignInButton({
  onCredential,
  onError,
}: {
  onCredential: (idToken: string) => void
  onError: (message: string) => void
}) {
  const buttonRef = useRef<HTMLDivElement>(null)
  const onCredentialRef = useRef(onCredential)
  const onErrorRef = useRef(onError)
  const [scriptLoaded, setScriptLoaded] = useState(false)

  useEffect(() => {
    onCredentialRef.current = onCredential
    onErrorRef.current = onError
  }, [onCredential, onError])

  useEffect(() => {
    if (!clientId) return
    const scriptId = 'google-identity-services'
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null
    const script = existing ?? document.createElement('script')
    let active = true
    const render = () => {
      if (!active || !buttonRef.current || !window.google) return
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          if (!credential) onErrorRef.current('Google did not return an ID token. Try again.')
          else onCredentialRef.current(credential)
        },
      })
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        width: Math.min(buttonRef.current.clientWidth || 360, 360),
      })
      setScriptLoaded(true)
    }

    if (window.google) {
      render()
    } else {
      script.id = scriptId
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.addEventListener('load', render, { once: true })
      script.addEventListener('error', () => onErrorRef.current('Google sign-in could not be loaded.'), { once: true })
      if (!existing) document.head.appendChild(script)
    }

    return () => {
      active = false
      if (buttonRef.current) buttonRef.current.replaceChildren()
    }
  }, [])

  if (!clientId) {
    return (
      <div className="google-sign-in">
        <button className="button ghost auth-submit" type="button" disabled>
          Continue with Google
        </button>
        <small>Google sign-in is waiting for the OAuth client ID configuration.</small>
      </div>
    )
  }

  return (
    <div className="google-sign-in">
      <div ref={buttonRef} aria-label="Continue with Google" />
      {!scriptLoaded && <small>Loading Google sign-in…</small>}
    </div>
  )
}
