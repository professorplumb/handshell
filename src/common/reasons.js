/** Why signing or the camera stopped, in words for the person. */
const BUSY = 'Sign-Speak is busy. Try again in a few minutes.'
const REASONS = {
  invalid_invite: 'That invite code is not right. Check it and try again.',
  invites_unavailable: 'Invite codes are not set up on this server yet.',
  too_many_attempts: 'Too many sessions started. Wait a while, then try again.',
  server_unreachable: 'Handshell could not reach its server. Check your internet connection, then try again.',
  network_failed: 'The network request failed. Check your internet connection, then try again.',
  no_access: 'Enter your invite code or API key to continue.',
  invalid_api_key: 'Sign-Speak did not accept that key.',
  wrong_key_type: 'That is not the right kind of key. Use one that starts with s8k_sk_.',
  insufficient_credits: 'The Sign-Speak account is out of credits.',
  quota_exceeded: 'The Sign-Speak account has reached its limit.',
  too_many_waiting: BUSY,
  waiting_timeout: BUSY,
  overloaded: BUSY,
  connection_lost: 'The connection to Sign-Speak was lost. Turn signing on to reconnect.',
  idle: 'Signing turned off after 5 minutes without any signing.',
  connect_timeout: 'Handshell could not connect to Sign-Speak after several tries. Check your internet connection, then turn signing on again.',
  camera_timeout: 'The camera is not sending any video. Close other apps that use it, then try again.',
  camera_lost: 'The camera was disconnected.',
  NotAllowedError: 'Camera access is blocked. Allow it in your browser settings, then try again.',
  NotFoundError: 'No camera was found.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
}
const ACCESS_REASONS = ['invalid_invite', 'no_access', 'invalid_api_key', 'wrong_key_type']

export const explain = reason => REASONS[reason] ?? `Something went wrong (${reason}). Turn signing on to try again.`
export const isAccessProblem = reason => ACCESS_REASONS.includes(reason)
