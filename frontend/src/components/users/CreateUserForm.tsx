'use client';

import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useCreateUser } from '@/hooks/useUsers';
import { ApiError } from '@/lib/api-client';

interface FormErrors {
  name?: string;
  phone?: string;
  email?: string;
}

const EMPTY_FORM = { name: '', phone: '', email: '' };

/**
 * Client-side checks here are for fast feedback only — the API validates every
 * field again and is the authority. This form never decides whether data is
 * acceptable; it only avoids a round trip for obvious mistakes.
 */
function validate(values: typeof EMPTY_FORM): FormErrors {
  const errors: FormErrors = {};

  if (values.name.trim().length < 2) {
    errors.name = 'Enter the full name (at least 2 characters).';
  }
  if (!/^\+?[1-9]\d{7,14}$/.test(values.phone.replace(/[\s-]/g, ''))) {
    errors.phone = 'Enter an international number, for example +923001234567.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }

  return errors;
}

export function CreateUserForm() {
  const [values, setValues] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const createUser = useCreateUser();

  function handleChange(field: keyof typeof EMPTY_FORM, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage(null);

    const validationErrors = validate(values);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    try {
      const user = await createUser.mutateAsync(values);
      setSuccessMessage(`${user.name} was created.`);
      setValues(EMPTY_FORM);
    } catch {
      // Rendered from the mutation's error state below.
    }
  }

  const submissionError = createUser.error;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <TextField
        id="user-name"
        label="Full name"
        value={values.name}
        onChange={(event) => handleChange('name', event.target.value)}
        placeholder="Ayesha Khan"
        error={errors.name}
        autoComplete="name"
      />
      <TextField
        id="user-phone"
        label="Phone"
        value={values.phone}
        onChange={(event) => handleChange('phone', event.target.value)}
        placeholder="+923001234567"
        hint="International format. Must be unique."
        error={errors.phone}
        autoComplete="tel"
      />
      <TextField
        id="user-email"
        label="Email"
        type="email"
        value={values.email}
        onChange={(event) => handleChange('email', event.target.value)}
        placeholder="ayesha.khan@example.com"
        hint="Stored in lowercase. Must be unique."
        error={errors.email}
        autoComplete="email"
      />

      {submissionError && (
        <Alert
          tone="error"
          title={
            submissionError instanceof ApiError && submissionError.code === 'CONFLICT'
              ? 'This user already exists'
              : 'Could not create the user'
          }
        >
          <p>{submissionError.message}</p>
          {submissionError instanceof ApiError && submissionError.details && (
            <ul className="mt-1 list-inside list-disc">
              {submissionError.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      {successMessage && <Alert tone="success" title={successMessage} />}

      <div>
        <Button type="submit" isLoading={createUser.isPending}>
          {createUser.isPending ? 'Creating…' : 'Create user'}
        </Button>
      </div>
    </form>
  );
}
