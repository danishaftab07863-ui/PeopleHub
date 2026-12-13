
const mongoose = require("mongoose");

const leaveSchema = new mongoose.Schema(
    {
        employee: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Employee",
            required: true,
        },
        leaveType: {
            type: String,
            enum: ["Casual", "Sick", "Earned", "Other"],
            required: true,
        },
        startDate: {
            type: Date,
            required: true,
        },
        endDate: {
            type: Date,
            required: true,
        },
        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 500,
        },
        status: {
            type: String,
            enum: ["Pending", "Approved", "Rejected"],
            default: "Pending",
        },
        reviewedBy: {
            type: String,
            default: null,
        },
        reviewedAt: {
            type: Date,
            default: null,
        },
        adminNote: {
            type: String,
            default: "",
            maxlength: 500,
        },
    },
    { timestamps: true }
);

leaveSchema.index({ employee: 1, startDate: 1, endDate: 1 });

module.exports =
    mongoose.models.Leave || mongoose.model("Leave", leaveSchema);
