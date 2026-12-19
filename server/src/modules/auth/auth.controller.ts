import type { AuthUser } from '../../common'
import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common'
import { CurrentUser, Public } from '../../common'
import { AuthService } from './auth.service'
import {
  LoginRequestDto,
  RefreshTokenRequestDto,
  RegisterRequestDto,
} from './dto/auth.dto'

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterRequestDto) {
    return this.authService.register(dto)
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(@Body() dto: LoginRequestDto) {
    return this.authService.login(dto)
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenRequestDto) {
    return this.authService.refresh(dto)
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout')
  logout(@Body() dto: Partial<RefreshTokenRequestDto>) {
    return this.authService.logout(dto?.refreshToken)
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.getProfile(user.userId)
  }
}
