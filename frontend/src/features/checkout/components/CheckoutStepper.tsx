import React from 'react';
import { Check, ShoppingCart, CreditCard, PackageCheck } from 'lucide-react';

export interface CheckoutStepperProps {
  currentStep: 1 | 2 | 3;
}

const STEPS = [
  { step: 1 as const, label: '1. Giỏ hàng', Icon: ShoppingCart },
  { step: 2 as const, label: '2. Thông tin & Thanh toán', Icon: CreditCard },
  { step: 3 as const, label: '3. Hoàn tất đơn hàng', Icon: PackageCheck },
];

export const CheckoutStepper: React.FC<CheckoutStepperProps> = ({ currentStep }) => {
  return (
    <div
      data-testid="checkout-stepper"
      className="bg-white border border-slate-200 rounded-2xl px-4 py-3.5 shadow-sm"
    >
      <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
        {STEPS.map(({ step, label, Icon }, idx) => {
          const isCompleted = step < currentStep;
          const isActive = step === currentStep;
          return (
            <React.Fragment key={step}>
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 transition ${
                    isCompleted
                      ? 'bg-emerald-500 text-white'
                      : isActive
                        ? 'bg-smart-blue text-white ring-4 ring-blue-100'
                        : 'bg-slate-100 text-slate-400 border border-slate-200'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>
                <span
                  className={`text-xs sm:text-sm font-bold truncate ${
                    isCompleted
                      ? 'text-emerald-700'
                      : isActive
                        ? 'text-smart-blue'
                        : 'text-slate-400'
                  }`}
                >
                  {label}
                </span>
              </div>
              {idx < STEPS.length - 1 && (
                <div
                  className={`flex-1 h-0.5 rounded-full min-w-[20px] ${
                    step < currentStep ? 'bg-emerald-400' : 'bg-slate-200'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
