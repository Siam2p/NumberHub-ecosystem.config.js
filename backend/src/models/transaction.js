import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['CHARGE', 'REFUND', 'CREDIT'], required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 },
    status: { type: String, enum: ['PENDING', 'COMPLETED', 'FAILED'], default: 'PENDING', index: true },
    description: { type: String, required: true, trim: true }
  },
  { timestamps: true }
);

export const Transaction = mongoose.model('Transaction', transactionSchema);

