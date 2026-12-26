import React from 'react';
import { fieldErrorId } from '@/hooks/useFieldErrors';

interface FieldErrorProps {
  field: string;
  message?: string;
}

export const FieldError: React.FC<FieldErrorProps> = ({ field, message }) =>
  message ? (
    <p id={fieldErrorId(field)} role="alert" className="text-xs font-semibold text-smart-red">
      {message}
    </p>
  ) : null;
