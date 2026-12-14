import { Module } from '@nestjs/common';
import { BooksModule } from '../books/books.module';
import { ReservationSweeper } from './reservation-sweeper';
import { StockGrpcController } from './stock.grpc.controller';
import { StockService } from './stock.service';

@Module({
  imports: [BooksModule],
  controllers: [StockGrpcController],
  providers: [StockService, ReservationSweeper],
  exports: [StockService],
})
export class StockModule {}
