export type {
  AuthTokens,
  Login,
  RefreshToken,
  Register,
  UserProfile,
} from '@everyone-agent/shared'

export interface Logout {
  refreshToken: string | null
}

export interface LogoutResult {
  loggedOut: true
}
