import { Global, Module } from '@nestjs/common';
import { KitchenGateway } from './kitchen.gateway.js';

@Global()
@Module({
  providers: [KitchenGateway],
  exports: [KitchenGateway],
})
export class RealtimeModule {}
