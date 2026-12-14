import mongoose from 'mongoose';

const phoneNumberSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true, trim: true },
    country: { type: String, required: true, trim: true, index: true },
    countryCode: { type: String, required: true, trim: true },
    provider: { type: String, required: true, trim: true },
    providerNumberId: { type: String, required: true, trim: true },
    capabilities: { type: [String], default: [] },
    status: { type: String, enum: ['AVAILABLE', 'ASSIGNED', 'RELEASED', 'DISABLED'], default: 'AVAILABLE', index: true },
    rentalPrice: { type: mongoose.Schema.Types.Decimal128, required: true, min: 0 }
  },
  { timestamps: true }
);

export const PhoneNumber = mongoose.model('PhoneNumber', phoneNumberSchema);

