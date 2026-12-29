import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Public, type AuthRequest } from "../platform/auth.js";
import { revision } from "../care/care.service.js";
import { PageDto } from "../care/dto.js";
import {
  CareFeeIntentDto,
  ClaimDecisionDto,
  ClaimReferralDto,
  ClaimSettlementDto,
  ClaimVetOpinionDto,
  ClaimsPageDto,
  CreateClaimDto,
  CreateLoanDto,
  CreateLoanQuoteDto,
  CreatePolicyDto,
  CreateValuationDto,
  DisburseLoanDto,
  GraceDecisionDto,
  LoanDecisionDto,
  LoansPageDto,
  PoliciesPageDto,
  PolicyDecisionDto,
  PolicyPremiumIntentDto,
  ProviderWebhookDto,
  RenewPolicyDto,
  RepaymentIntentDto,
  ValuationRequestDto,
} from "./dto.js";
import { FinanceService } from "./finance.service.js";

@Controller()
export class FinanceController {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  @Get("banks")
  banks(@Query() q: PageDto) {
    return this.finance.institutions("BANK", q);
  }

  @Get("valuation-requests")
  valuationRequests(@Req() r: AuthRequest, @Query() q: PageDto) {
    return this.finance.valuationRequests(r.principal, q);
  }

  @Post("valuation-requests")
  requestValuation(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: ValuationRequestDto,
  ) {
    return this.finance.requestValuation(r.principal, key, d);
  }

  @Post("valuation-requests/:id/withdraw")
  @HttpCode(200)
  withdrawValuation(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
  ) {
    return this.finance.withdrawValuation(r.principal, key, id);
  }

  @Get("bank/valuations")
  bankValuations(@Req() r: AuthRequest, @Query() q: PageDto) {
    return this.finance.bankValuations(r.principal, q);
  }

  @Post("valuations")
  @HttpCode(200)
  createValuation(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CreateValuationDto,
  ) {
    return this.finance.createValuation(r.principal, key, d);
  }

  @Post("valuations/:id/approve")
  @HttpCode(200)
  approveValuation(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
  ) {
    return this.finance.approveValuation(r.principal, id, key, revision(match));
  }

  @Get("animals/collateral-eligibility")
  batchCollateralEligibility(
    @Req() r: AuthRequest,
    @Query() q: PageDto,
  ) {
    return this.finance.batchCollateralEligibility(r.principal, q);
  }

  @Get("animals/:id/valuations")
  listValuations(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.listValuations(r.principal, id);
  }

  @Get("animals/:id/collateral-eligibility")
  collateralEligibility(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.collateralEligibility(r.principal, id);
  }

  @Get("animals/:id/collateral-risk")
  collateralRiskSummary(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.collateralRiskSummary(r.principal, id);
  }

  @Post("loans/quotes")
  @HttpCode(200)
  createQuote(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CreateLoanQuoteDto,
  ) {
    return this.finance.createQuote(r.principal, key, d);
  }

  @Post("loans")
  @HttpCode(200)
  createLoan(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CreateLoanDto,
  ) {
    return this.finance.createLoan(r.principal, key, d);
  }

  @Get("loans")
  listLoans(@Req() r: AuthRequest, @Query() q: LoansPageDto) {
    return this.finance.listLoans(r.principal, q);
  }

  @Get("loans/:id")
  loanDetail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.loanDetail(r.principal, id);
  }

  @Get("loans/:id/installments")
  listInstallments(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.listInstallments(r.principal, id);
  }

  @Post("loans/:id/decision")
  @HttpCode(200)
  decideLoan(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: LoanDecisionDto,
  ) {
    return this.finance.decideLoan(r.principal, id, key, revision(match), d);
  }

  @Post("loans/:id/disburse")
  @HttpCode(200)
  disburseLoan(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: DisburseLoanDto,
  ) {
    return this.finance.disburseLoan(r.principal, id, key, revision(match), d);
  }

  @Post("loans/:id/repayment-intents")
  @HttpCode(200)
  createRepaymentIntent(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: RepaymentIntentDto,
  ) {
    return this.finance.createRepaymentIntent(r.principal, id, key, d);
  }

  @Post("loans/:id/grace")
  @HttpCode(200)
  grantGrace(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: GraceDecisionDto,
  ) {
    return this.finance.grantGrace(r.principal, id, key, revision(match), d);
  }

  @Post("payments/care-fee-intents")
  @HttpCode(200)
  createCareFeeIntent(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CareFeeIntentDto,
  ) {
    return this.finance.createCareFeeIntent(r.principal, key, d);
  }

  @Get("me/wallet")
  wallet(@Req() r: AuthRequest) {
    return this.finance.wallet(r.principal);
  }

  @Get("payments/:id")
  paymentDetail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.paymentDetail(r.principal, id);
  }

  @Post("webhooks/payments/sandbox")
  @Public()
  @HttpCode(200)
  handleWebhook(
    @Headers("x-palito-signature") signature: string | undefined,
    @Body() d: ProviderWebhookDto,
  ) {
    return this.finance.handleWebhook(signature, d);
  }

  @Post("payment-intents/:id/sandbox-complete")
  @HttpCode(200)
  sandboxCompletePaymentIntent(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.sandboxCompletePaymentIntent(r.principal, id);
  }

  @Get("admin/ledger/reconciliation")
  reconcileLedger(@Req() r: AuthRequest) {
    return this.finance.reconcileLedger(r.principal);
  }

  @Get("loans/:id/settlements")
  listLoanSettlements(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.finance.listLoanSettlements(r.principal, id);
  }

  @Post("policies")
  @HttpCode(200)
  applyPolicy(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CreatePolicyDto,
  ) {
    return this.finance.applyPolicy(r.principal, key, d);
  }

  @Get("insurers")
  insurers(@Query() q: PageDto) {
    return this.finance.institutions("INSURER", q);
  }

  @Get("policies")
  listPolicies(@Req() r: AuthRequest, @Query() q: PoliciesPageDto) {
    return this.finance.listPolicies(r.principal, q);
  }

  @Get("policies/:id")
  policyDetail(@Req() r: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.finance.policyDetail(r.principal, id);
  }

  @Post("policies/:id/decision")
  @HttpCode(200)
  decidePolicy(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: PolicyDecisionDto,
  ) {
    return this.finance.decidePolicy(r.principal, id, key, revision(match), d);
  }

  @Post("policies/:id/premium-intents")
  @HttpCode(200)
  createPolicyPremiumIntent(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: PolicyPremiumIntentDto,
  ) {
    return this.finance.createPolicyPremiumIntent(
      r.principal,
      id,
      key,
      revision(match),
      d,
    );
  }

  @Post("policies/:id/renewals")
  @HttpCode(200)
  renewPolicy(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: RenewPolicyDto,
  ) {
    return this.finance.renewPolicy(r.principal, id, key, d);
  }

  @Post("claims")
  @HttpCode(200)
  submitClaim(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: CreateClaimDto,
  ) {
    return this.finance.submitClaim(r.principal, key, d);
  }

  @Get("claims")
  listClaims(@Req() r: AuthRequest, @Query() q: ClaimsPageDto) {
    return this.finance.listClaims(r.principal, q);
  }

  @Get("claims/:id")
  claimDetail(@Req() r: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.finance.claimDetail(r.principal, id);
  }

  @Post("claims/:id/review-requests")
  @HttpCode(200)
  requestClaimReview(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
  ) {
    return this.finance.requestClaimReview(
      r.principal,
      id,
      key,
      revision(match),
    );
  }

  @Post("claims/:id/referrals")
  @HttpCode(200)
  referClaimToVet(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: ClaimReferralDto,
  ) {
    return this.finance.referClaimToVet(
      r.principal,
      id,
      key,
      revision(match),
      d,
    );
  }

  @Post("claims/:id/opinions")
  @HttpCode(200)
  submitClaimVetOpinion(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: ClaimVetOpinionDto,
  ) {
    return this.finance.submitClaimVetOpinion(
      r.principal,
      id,
      key,
      revision(match),
      d,
    );
  }

  @Post("claims/:id/decision")
  @HttpCode(200)
  decideClaim(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: ClaimDecisionDto,
  ) {
    return this.finance.decideClaim(r.principal, id, key, revision(match), d);
  }

  @Post("claims/:id/settlements")
  @HttpCode(200)
  settleClaim(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") match: string | undefined,
    @Body() d: ClaimSettlementDto,
  ) {
    return this.finance.settleClaim(r.principal, id, key, revision(match), d);
  }
}
