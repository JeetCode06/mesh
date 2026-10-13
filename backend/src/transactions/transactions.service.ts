import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transaction } from './entities/transaction.entity';

interface CreateTransactionData {
  user_id: string;
  registration_id?: string;
  amount: number;
  gateway_txn_id?: string;
  status: string;
}

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly txRepo: Repository<Transaction>,
  ) {}

  async create(data: CreateTransactionData): Promise<Transaction> {
    const transaction = this.txRepo.create(data);
    return this.txRepo.save(transaction);
  }

  async findAll(userId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.txRepo.findAndCount({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      skip,
      take: limit,
    });

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string, userId?: string): Promise<Transaction> {
    const tx = await this.txRepo.findOne({ where: { id } });
    if (!tx) throw new NotFoundException('Transaction not found');
    if (userId && tx.user_id !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return tx;
  }

  async updateStatus(id: string, status: string): Promise<void> {
    await this.txRepo.update(id, { status });
  }

  // update refund ID after successful refund to prevent duplicates
  async updateRefundId(id: string, refundId: string): Promise<void> {
    await this.txRepo.update(id, { razorpay_refund_id: refundId });
  }

  // Used internally by PaymentsService when auto-refunding on event cancellation
  async findByRegistrationId(registrationId: string): Promise<Transaction[]> {
    return this.txRepo.find({
      where: { registration_id: registrationId },
      order: { created_at: 'DESC' },
    });
  }
}
