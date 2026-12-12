import nodemailer from "nodemailer";
const transport=nodemailer.createTransport({
  host:process.env.EMAIL_SERVER_HOST || "localhost",
  port:Number(process.env.EMAIL_SERVER_PORT || 587),
  secure:Number(process.env.EMAIL_SERVER_PORT || 587)===465,
  auth:{user:process.env.EMAIL_SERVER_USER || "",pass:process.env.EMAIL_SERVER_PASSWORD || ""},
  connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,
});
export async function sendVerificationEmail(to:string,token:string) {
  // Fixed configured origin, never the request Host or an applicant-provided URL.
  const origin=new URL(process.env.TAGENT_PUBLIC_ORIGIN || "https://www.tolley.io");
  if(origin.protocol!=="https:")throw new Error("Verification email requires an HTTPS origin");
  const url=new URL("/leads/account",origin.origin);
  // Fragment avoids putting the secret in server access logs and Referer headers.
  url.hash=`verify=${token}`;
  await transport.sendMail({from:process.env.EMAIL_FROM || "T-Agent <support@tolley.io>",to,
    subject:"Verify your T-Agent agent account",
    text:`You requested verification for a T-Agent account. Sign in to the same account, then open this link and select Confirm email:\n\n${url.toString()}\n\nThis link expires in 30 minutes and can only be used once. If you did not request this, ignore this email. No account has been approved.`});
}
