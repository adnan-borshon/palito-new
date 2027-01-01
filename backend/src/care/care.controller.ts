import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  Patch,
  Param,
  Query,
  Req,
  Res,
  Headers,
  ParseUUIDPipe,
  BadRequestException,
} from "@nestjs/common";
import type { Response } from "express";
import type { AuthRequest } from "../platform/auth.js";
import { CareService, revision } from "./care.service.js";
import {
  AmendmentDto,
  RevokeDeviceDto,
  PushDeviceDto,
  AreaDto,
  WarningDto,
  VaccineReportDto,
  VaccineVisitDto,
  AnimalDto,
  AnimalEditDto,
  BookingDto,
  CompletionDto,
  DecisionDto,
  FarmDto,
  FileCompletionDto,
  NoteDto,
  PageDto,
  ReasonDto,
  ReminderDto,
  RescheduleDto,
  SlotsDto,
  SlotChangesDto,
  ScheduleQueryDto,
  UploadDto,
  VetProfileDto,
  VetsPageDto,
} from "./dto.js";
@Controller()
export class CareController {
  constructor(private readonly care: CareService) {}
  @Get("vaccination-schedule")
  vaccineSchedule(@Req() r: AuthRequest) {
    return this.care.vaccineSchedule(r.principal);
  }
  @Post("me/push-device/revoke")
  revokeDevice(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: RevokeDeviceDto,
  ) {
    return this.care.revokeDevice(r.principal, k, d.handle);
  }
  @Post("me/push-device")
  pushDevice(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: PushDeviceDto,
  ) {
    return this.care.pushDevice(r.principal, k, d);
  }
  @Get("local-areas")
  areas(@Req() r: AuthRequest) {
    return this.care.areas(r.principal);
  }
  @Post("me/area")
  area(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: AreaDto,
  ) {
    return this.care.setArea(r.principal, key, d);
  }
  @Get("area-warnings")
  warnings(@Req() r: AuthRequest) {
    return this.care.warnings(r.principal);
  }
  @Post("area-warnings")
  publish(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: WarningDto,
  ) {
    return this.care.publishWarning(r.principal, key, d);
  }
  @Patch("area-warnings/:id")
  revise(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") key: string | undefined,
    @Body() d: WarningDto,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("if-match") v: string | undefined,
  ) {
    return this.care.publishWarning(r.principal, key, d, id, revision(v));
  }
  @Get("farms") farms(@Req() r: AuthRequest, @Query() q: PageDto) {
    return this.care.farms(r.principal, q);
  }
  @Get("farms/:id") farmDetail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.farmDetail(r.principal, id);
  }
  @Post("farms") farm(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: FarmDto,
  ) {
    return this.care.createFarm(r.principal, k, d);
  }
  @Patch("farms/:id") editFarm(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: FarmDto,
  ) {
    return this.care.editFarm(r.principal, id, k, revision(v), d);
  }
  @Put("farms/:id/photo") uploadFarmPhoto(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("content-type") type: string | undefined,
  ) {
    const body = r.body as unknown;
    if (!Buffer.isBuffer(body) || Array.isArray(body)) {
      throw new BadRequestException("Provide a PNG, JPEG, or WebP farm photo.");
    }
    return this.care.uploadFarmPhoto(r.principal, id, type ?? "", body);
  }
  @Get("farms/:id/photo") async downloadFarmPhoto(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const photo = await this.care.downloadFarmPhoto(r.principal, id);
    response.setHeader("Content-Type", photo.contentType);
    response.setHeader("Cache-Control", "private, max-age=300");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("ETag", `"${photo.sha256}"`);
    response.send(Buffer.from(photo.bytes));
  }
  @Delete("farms/:id/photo") deleteFarmPhoto(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.deleteFarmPhoto(r.principal, id);
  }
  @Get("animals") animals(@Req() r: AuthRequest, @Query() q: PageDto) {
    return this.care.animals(r.principal, q);
  }
  @Post("animals") animal(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: AnimalDto,
  ) {
    return this.care.createAnimal(r.principal, k, d);
  }
  @Post("animals/:id/vaccinations/reports")
  reportVaccine(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Body() dto: VaccineReportDto,
  ) {
    return this.care.reportVaccine(r.principal, id, key, dto);
  }
  @Post("consultations/:id/vaccinations")
  vaccineVisit(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") key: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() dto: VaccineVisitDto,
  ) {
    return this.care.vaccineVisit(r.principal, id, key, revision(v), dto);
  }
  @Get("animals/:id/urgent-slots") urgentSlots(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.urgentSlots(r.principal, id);
  }
  @Get("animals/:id/passport") passport(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.passport(r.principal, id);
  }
  @Get("animals/:id/records") records(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: PageDto,
  ) {
    return this.care.records(r.principal, id, q);
  }
  @Get("animals/:id/files") files(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: PageDto,
  ) {
    return this.care.files(r.principal, id, q);
  }
  @Patch("animals/:id") editAnimal(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: AnimalEditDto,
  ) {
    return this.care.editAnimal(r.principal, id, k, revision(v), d);
  }
  @Put("animals/:id/photo") uploadAnimalPhoto(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("content-type") type: string | undefined,
  ) {
    const body = r.body as unknown;
    if (!Buffer.isBuffer(body) || Array.isArray(body)) {
      throw new BadRequestException("Provide a PNG, JPEG, or WebP animal photo.");
    }
    return this.care.uploadAnimalPhoto(r.principal, id, type ?? "", body);
  }
  @Post("animals/:id/archive") archive(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: ReasonDto,
  ) {
    return this.care.archive(r.principal, id, k, revision(v), d.reason);
  }
  @Post("animals/:id/observations") observation(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: NoteDto,
  ) {
    return this.care.observation(r.principal, id, k, d.note);
  }
  @Get("vets") vets(@Query() q: VetsPageDto) {
    return this.care.vets(q);
  }
  @Get("vets/me/availability") schedule(@Req() r: AuthRequest, @Query() q: ScheduleQueryDto) {
    return this.care.schedule(r.principal, q.after);
  }
  @Patch("vets/me/availability") changeAvailability(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: SlotChangesDto,
  ) {
    return this.care.availability(r.principal, k, revision(v), d.startsAt, d.action);
  }
  @Put("vets/me/availability") availability(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: SlotsDto,
  ) {
    return this.care.availability(r.principal, k, revision(v), d.startsAt);
  }
  @Put("vets/me/profile") profile(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: VetProfileDto,
  ) {
    return this.care.profile(r.principal, k, revision(v), d);
  }
  @Get("vets/:id") professional(@Param("id", ParseUUIDPipe) id: string) {
    return this.care.professional(id);
  }
  @Get("vets/:id/slots") slots(@Param("id", ParseUUIDPipe) id: string) {
    return this.care.slots(id);
  }
  @Get("appointments") appointments(
    @Req() r: AuthRequest,
    @Query() q: PageDto,
  ) {
    return this.care.appointments(r.principal, q);
  }
  @Get("appointments/:id") detail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.appointmentDetail(r.principal, id);
  }
  @Post("appointments") book(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: BookingDto,
  ) {
    return this.care.book(r.principal, k, d);
  }
  @Post("appointments/:id/decision") decision(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: DecisionDto,
  ) {
    return this.care.decision(r.principal, id, k, revision(v), d);
  }
  @Post("appointments/:id/cancellation") cancel(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: ReasonDto,
  ) {
    return this.care.cancel(r.principal, id, k, revision(v), d.reason);
  }
  @Post("appointments/:id/reschedule") reschedule(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: RescheduleDto,
  ) {
    return this.care.reschedule(r.principal, id, k, revision(v), d.slotId);
  }
  @Post("appointments/:id/consent-withdrawal") withdraw(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
  ) {
    return this.care.withdraw(r.principal, id, k);
  }
  @Post("appointments/:id/consultations") start(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
  ) {
    return this.care.start(r.principal, id, k, revision(v));
  }
  @Post("consultations/:id/completion") complete(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: CompletionDto,
  ) {
    return this.care.complete(r.principal, id, k, revision(v), d);
  }
  @Get("prescriptions") prescriptions(
    @Req() r: AuthRequest,
    @Query() q: PageDto,
  ) {
    return this.care.prescriptions(r.principal, q);
  }
  @Get("prescriptions/:id") prescription(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.prescription(r.principal, id);
  }
  @Post("records/:id/amendments") amend(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: AmendmentDto,
  ) {
    return this.care.amend(r.principal, id, k, d);
  }
  @Get("reminders") reminders(@Req() r: AuthRequest, @Query() q: PageDto) {
    return this.care.reminders(r.principal, q);
  }
  @Get("reminders/:id") reminderDetail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.reminderDetail(r.principal, id);
  }
  @Patch("reminders/:id") reminder(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Headers("if-match") v: string | undefined,
    @Body() d: ReminderDto,
  ) {
    return this.care.reminder(r.principal, id, k, revision(v), d.enabled);
  }
  @Post("files/uploads") upload(
    @Req() r: AuthRequest,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: UploadDto,
  ) {
    return this.care.upload(r.principal, k, d);
  }
  @Put("files/:id/content") content(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("content-type") type: string,
  ) {
    const body = r.body as unknown;
    if (!Buffer.isBuffer(body) || Array.isArray(body)) {
      throw new BadRequestException();
    }
    return this.care.content(r.principal, id, type, body);
  }
  @Post("files/:id/completion") fileComplete(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Headers("idempotency-key") k: string | undefined,
    @Body() d: FileCompletionDto,
  ) {
    return this.care.fileComplete(r.principal, id, k, d.sha256);
  }
  @Get("files/:id") fileInfo(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.care.fileInfo(r.principal, id);
  }
  @Get("files/:id/download") async download(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const bytes = await this.care.download(r.principal, id);
    response.setHeader("Content-Type", "image/png");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="palito-${id}.png"`,
    );
    response.send(bytes);
  }
}
