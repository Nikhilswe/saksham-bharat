/** react-native-config on the web: build-time values (webpack DefinePlugin). Same origin as the API. */
const Config = {
  APP_ENV: 'web',
  DATA_SOURCE: process.env.SAKSHAM_DATA_SOURCE,
  MOCK_PROFILE: 'default',
  LOG_LEVEL: 'info',
  API_BASE_URL: '',
  BETA_OTP_CODE: process.env.SAKSHAM_BETA_OTP_CODE,
};
export default Config;
