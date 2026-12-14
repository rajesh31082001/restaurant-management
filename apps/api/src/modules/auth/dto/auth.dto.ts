import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Rajesh Pal', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'rajesh@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'StrongPass@123', minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;
}

export class RegisterRestaurantDto extends RegisterDto {
  @ApiProperty({ example: 'Spice Garden Kitchen', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  restaurantName: string;

  @ApiPropertyOptional({ example: 'Spice Garden Hospitality Pvt Ltd', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  legalName?: string;

  @ApiPropertyOptional({ example: 'spice-garden-kitchen', maxLength: 100 })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'restaurantSlug must be lowercase alphanumeric with hyphens',
  })
  @MaxLength(100)
  restaurantSlug?: string;

  @ApiPropertyOptional({ example: '27ABCDE1234F1Z5', maxLength: 15 })
  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @ApiPropertyOptional({ example: 'Kolkata Flagship', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  branchName?: string;

  @ApiPropertyOptional({ example: 'KOL-01', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  branchCode?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'rajesh@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty({ description: 'Active refresh token' })
  @IsString()
  @MinLength(10)
  refreshToken: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'rajesh@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Password reset token delivered via email' })
  @IsString()
  @MinLength(16)
  token: string;

  @ApiProperty({ example: 'NewStrongPass@123', minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}

export class VerifyEmailDto {
  @ApiProperty({ description: 'Email verification token' })
  @IsString()
  @MinLength(16)
  token: string;
}
