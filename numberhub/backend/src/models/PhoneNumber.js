const mongoose = require('mongoose');

const phoneNumberSchema = new mongoose.Schema(
  {
    number: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    countryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Country',
      required: true,
      index: true,
    },
    provider: {
      type: String,
      required: true,
      default: 'mock',
      trim: true,
    },
    providerNumberId: {
      type: String,
      default: '',
      trim: true,
    },
    capabilities: {
      type: [String],
      default: ['sms'],
    },
    status: {
      type: String,
      enum: ['available', 'assigned', 'suspended', 'maintenance', 'otp_used', 'whatsapp_active', 'shown_used'],
      default: 'available',
      index: true,
    },
    hasReceivedOtp: {
      type: Boolean,
      default: false,
      index: true,
    },
    whatsappStatus: {
      type: String,
      enum: ['unchecked', 'registered', 'not_registered'],
      default: 'unchecked',
      index: true,
    },
    whatsappCheckedAt: {
      type: Date,
      default: null,
    },
    currentAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for querying available numbers in a country
phoneNumberSchema.index({ countryId: 1, status: 1 });

const PhoneNumber = mongoose.model('PhoneNumber', phoneNumberSchema);

module.exports = PhoneNumber;
