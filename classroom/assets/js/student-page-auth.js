import { applyStudentIdentity, initializeStudentPage } from "./student-auth-context.js?v=20261218-studentidentity2";

// Apply the identity after the protected context is ready. The explicit second
// application keeps page-level account fields synchronized even when another
// student module was loaded earlier from a different cache-busted URL.
initializeStudentPage().then((context) => {
  if (context) applyStudentIdentity(context);
});
