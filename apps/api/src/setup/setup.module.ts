import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { SetupController } from './setup.controller.js';

@Module({
  imports: [UsersModule],
  controllers: [SetupController],
})
export class SetupModule {}
