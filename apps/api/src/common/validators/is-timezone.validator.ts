import {
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';

export function isValidIanaTimeZone(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates that a string is a valid IANA time zone identifier (e.g. "Asia/Kolkata").
 */
export function IsIanaTimeZone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isIanaTimeZone',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid IANA timezone (e.g. Asia/Kolkata)`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isValidIanaTimeZone(value);
        },
      },
    });
  };
}
