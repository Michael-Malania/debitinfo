import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CmsService } from './cms.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CmsController {
  constructor(private readonly cmsService: CmsService) {}

  @Public()
  @Get('public/sections')
  async getPublicSections(@Query('pageKey') pageKey?: string) {
    return this.cmsService.getPublicSections(pageKey);
  }

  @Public()
  @Get('public/posts')
  async getPublicPosts() {
    return this.cmsService.getPublicPosts();
  }

  @Get('admin/overview')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async getAdminOverview() {
    return this.cmsService.getAdminOverview();
  }

  @Put('sections/:key')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async updateSection(
    @Param('key') key: string,
    @Body() dto: { isVisible?: boolean; sectionLabel?: string; content?: Record<string, any> },
    @CurrentUser() user: any,
  ) {
    return this.cmsService.updateSection(key, dto, user);
  }

  @Post('sections/:key/reset')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async resetSection(@Param('key') key: string, @CurrentUser() user: any) {
    return this.cmsService.resetSection(key, user);
  }

  @Post('posts')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async createPost(@Body() dto: any, @CurrentUser() user: any) {
    return this.cmsService.createPost(dto, user);
  }

  @Patch('posts/:id')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async updatePost(@Param('id') id: string, @Body() dto: any, @CurrentUser() user: any) {
    return this.cmsService.updatePost(id, dto, user);
  }

  @Delete('posts/:id')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async deletePost(@Param('id') id: string, @CurrentUser() user: any) {
    return this.cmsService.deletePost(id, user);
  }

  @Get('media')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async getMedia() {
    return this.cmsService.getMedia();
  }

  @Post('media/upload')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async uploadMedia(@Req() req: any, @CurrentUser() user: any) {
    return this.cmsService.uploadMedia(req, user);
  }

  @Delete('media/:id')
  @Roles(UserRole.CONTENT_MANAGER, UserRole.ADMIN)
  async deleteMedia(@Param('id') id: string) {
    return this.cmsService.deleteMedia(id);
  }
}
