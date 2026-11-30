// Public API of the onboarding feature (M3.5): language → phone → OTP → consent → permissions.
export { LanguageScreen } from './screens/LanguageScreen';
export type { LanguageScreenProps } from './screens/LanguageScreen';
export { PhoneScreen } from './screens/PhoneScreen';
export type { PhoneScreenProps } from './screens/PhoneScreen';
export { OtpScreen } from './screens/OtpScreen';
export type { OtpScreenProps } from './screens/OtpScreen';
export { ConsentScreen } from './screens/ConsentScreen';
export type { ConsentScreenProps } from './screens/ConsentScreen';
export { PermissionsScreen } from './screens/PermissionsScreen';
export type { PermissionsScreenProps } from './screens/PermissionsScreen';
export { primeOtpForDev } from './model/onboarding';
