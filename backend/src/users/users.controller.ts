import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { FilterUserDto } from './dto/filter-users.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import userRoleEnum from './enums/userRoleEnum';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../auth/decorators/current-user.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { RequiresConfirmation } from '../common/security/admin-confirmation';
import { ApiTags } from '@nestjs/swagger';
import { PartnerRequestDto, ReviewPartnerDto } from './dto/partner.dto';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // A customer who ordered by phone is everyday work; another admin is not.
  @RequiresConfirmation(
    (request) =>
      ((request.body as { role?: unknown })?.role ??
        userRoleEnum.NormalUser) !== userRoleEnum.NormalUser,
  )
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Post()
  async create(
    @Body() createUserDto: CreateUserDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const newUser = await this.usersService.create(createUserDto, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    return { data: newUser, message: 'User created successfully' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Get()
  async findAll(@Query() query: FilterUserDto) {
    const users = await this.usersService.findAll(query);
    return { data: users, message: 'Users Found' };
  }

  // A customer asks to buy at wholesale prices. The answer shows on their
  // profile (partner_status, partner_review_note).
  @UseGuards(JwtAuthGuard)
  @Post('me/partner-request')
  async requestPartnership(
    @Body() dto: PartnerRequestDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const user = await this.usersService.requestPartnership(
      currentUser.userId,
      dto,
    );
    return { data: user, message: 'Partner request sent' };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id/partner')
  async reviewPartnership(
    @Param('id', ParseIdPipe) id: number,
    @Body() dto: ReviewPartnerDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const user = await this.usersService.reviewPartnership(id, dto, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    return { data: user, message: 'Partner status updated' };
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async findOne(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isOwner = id === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only view your own profile');
    }
    const foundUser = await this.usersService.findOne(id);
    return { data: foundUser, message: 'User Found' };
  }

  // Setting a password here - an admin's own included - is a way to keep an
  // account, so it is confirmed. Changing a name is not.
  @RequiresConfirmation(
    (request) =>
      (request.body as { password?: unknown })?.password !== undefined &&
      (request.user as CurrentUserPayload | undefined)?.role ===
        userRoleEnum.AdminUser,
  )
  @UseGuards(JwtAuthGuard)
  @Patch(':id')
  async update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateUserDto: UpdateUserDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isOwner = id === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only update your own profile');
    }

    // Setting a password here asks for no current password. Allowing that to
    // the owner meant anyone holding a stolen access token for 15 minutes
    // could choose a new password and take the account over for good. The
    // owner changes theirs through PATCH /auth/password, which checks the
    // current one; only an admin may set one here.
    if (updateUserDto.password !== undefined && !isAdmin) {
      throw new ForbiddenException(
        'Change your own password through PATCH /auth/password - it asks for your current password',
      );
    }
    const updatedUser = await this.usersService.update(id, updateUserDto, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    return { data: updatedUser, message: 'User Updated Successfully' };
  }

  @RequiresConfirmation()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id/role')
  async updateRole(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateUserRoleDto: UpdateUserRoleDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const updatedUser = await this.usersService.updateRole(
      id,
      updateUserRoleDto.role,
      { userId: currentUser.userId, label: currentUser.mobile ?? null },
    );
    return { data: updatedUser, message: 'User role updated successfully' };
  }

  @RequiresConfirmation(
    (request) =>
      (request.user as CurrentUserPayload | undefined)?.role ===
      userRoleEnum.AdminUser,
  )
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  async remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isOwner = id === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only delete your own profile');
    }
    await this.usersService.remove(id, {
      userId: currentUser.userId,
      label: currentUser.mobile ?? null,
    });
    return { message: 'User Deleted Successfully' };
  }
}
