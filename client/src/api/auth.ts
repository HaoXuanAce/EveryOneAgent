import type {
  AuthTokens,
  Login,
  Logout,
  LogoutResult,
  RefreshToken,
  Register,
  UserProfile,
} from './interface/auth'
import request from '@/utils/request'

export function loginApi(data: Login) {
  return request.post<AuthTokens>('/auth/login', data)
}

export function registerApi(data: Register) {
  return request.post<AuthTokens>('/auth/register', data)
}

export function refreshTokenApi(data: RefreshToken) {
  return request.post<AuthTokens>('/auth/refresh', data)
}

export function getMeApi() {
  return request.get<UserProfile>('/auth/me')
}

export function logoutApi(data: Logout) {
  return request.post<LogoutResult>('/auth/logout', data)
}
