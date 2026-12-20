import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  BranchRole,
  MembershipStatus,
  TenantRole,
} from '../../../generated/prisma/enums.js';

export class BranchAssignmentInput {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  branchId: string;

  @ApiProperty({ enum: BranchRole })
  @IsEnum(BranchRole)
  role: BranchRole;
}

export class AddRestaurantMemberDto {
  @ApiProperty({ example: 'staff@example.com' })
  @IsEmail()
  email: string;

  @ApiPropertyOptional({ enum: TenantRole })
  @IsOptional()
  @IsEnum(TenantRole)
  role?: TenantRole;

  @ApiPropertyOptional({ type: [BranchAssignmentInput] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BranchAssignmentInput)
  branchAssignments?: BranchAssignmentInput[];
}

export class UpdateMembershipDto {
  @ApiPropertyOptional({ enum: TenantRole, nullable: true })
  @IsOptional()
  @IsEnum(TenantRole)
  role?: TenantRole | null;

  @ApiPropertyOptional({ enum: MembershipStatus })
  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;
}

export class UpsertBranchMembershipDto {
  @ApiProperty({ enum: BranchRole })
  @IsEnum(BranchRole)
  role: BranchRole;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateStaffInvitationDto {
  @ApiProperty({ example: 'chef@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiPropertyOptional({ enum: TenantRole })
  @IsOptional()
  @IsEnum(TenantRole)
  tenantRole?: TenantRole;

  @ApiPropertyOptional({ type: [BranchAssignmentInput] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BranchAssignmentInput)
  branchAssignments?: BranchAssignmentInput[];
}

export class AcceptInvitationDto {
  @ApiProperty({ description: 'Staff invitation token' })
  @IsString()
  @MinLength(16)
  token: string;
}

export class AcceptInvitationWithSignupDto extends AcceptInvitationDto {
  @ApiProperty({ example: 'Chef Arjun', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'ChefPass@123', minLength: 8, maxLength: 128 })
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

export class CreateStaffAccountDto {
  @ApiProperty({ example: 'Rohan Sharma', maxLength: 150 })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'branch.admin@restaurant.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'StaffPass@123', minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiPropertyOptional({ example: '+919876543210', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ enum: TenantRole })
  @IsOptional()
  @IsEnum(TenantRole)
  tenantRole?: TenantRole;

  @ApiPropertyOptional({ type: [BranchAssignmentInput] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BranchAssignmentInput)
  branchAssignments?: BranchAssignmentInput[];
}
