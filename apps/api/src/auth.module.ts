import { StaffAttendanceAdjudicationController, AttendanceAppealController, AttendanceAppealAuthGuard } from './attendance-adjudication.controller.js';
import { ListingLifecycleController } from './listing-lifecycle.controller.js';
import { ListingLifecycleStore } from '@pachi/database';
import { ViewingAttendanceStore } from '@pachi/database';
import { ViewingController } from './viewing.controller.js';
import { ReviewStore, ReviewModerationStore, AttendanceAdjudicationStore } from '@pachi/database';
import { StaffReviewModerationController } from './staff-review-moderation.controller.js';
import { ReviewController, PublicProviderReviewController, PublicListingReviewController } from './review.controller.js';
import { OrganizationOwnerController, OrganizationOwnerNoStoreGuard } from './organization-owner.controller.js';
import { OrganizationOwnerStore } from '@pachi/database';
import { BlockController } from './block.controller.js';
import { OrganizationAssignmentsController } from './organization-assignments.controller.js';
import { OrganizationAssignmentStore } from '@pachi/database';
import { BlockStore } from '@pachi/database';
import { OrganizationAccessStore, OrganizationStore } from '@pachi/database';
import { OrganizationController, OrganizationNoStoreGuard } from './organization.controller.js';
import { OrganizationSettingsGuard } from './organization.guard.js';
import { StaffStore } from '@pachi/database';
import { StaffController, StaffAuthService } from './staff.controller.js';
import { Module } from '@nestjs/common';
import { createRemoteJWKSet } from 'jose';
import { AuthorityRiskStore, createDatabase, IdentityStore, InteractionStore, ConversationStore, ListingMediaStore, ListingModerationStore, ListingPhotoReviewStore, ListingSubmissionStore, PhoneVerificationStore, PropertyDraftStore, PublicListingStore } from '@pachi/database';
import { ClamAvScanner, LocalPrivateMediaStorage } from '@pachi/media';
import { loadConfig } from './config.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { CognitoAccessTokenVerifier } from './token-verifier.js';
import { LocalSmsDevelopmentController, LocalSmsSink, PhoneVerificationController, PhoneVerificationService } from './phone.js';
import { ProviderController } from './provider.controller.js';
import { ProviderStore } from '@pachi/database';
import { PropertyController } from './property.controller.js';
import { ProviderVerificationStore } from '@pachi/database';
import { StaffVerificationController } from './staff-verification.controller.js';
import { StaffListingPhotoController } from './staff-listing-photo.controller.js';
import { StaffListingModerationController } from './staff-listing-moderation.controller.js';
import { PublicListingController } from './public-listing.controller.js';
import { ConversationController } from './conversation.controller.js';
import { SavedListingStore } from '@pachi/database';
import { SavedListingController, SavedListingPrivacyGuard } from './saved-listing.controller.js';
import { InteractionController } from './interaction.controller.js';
import { StaffAuthorityRiskController } from './staff-authority-risk.controller.js';

const config = loadConfig();
const { client } = createDatabase();
export const authDatabaseClient = client;
const store = new IdentityStore(client);
const phoneStore = new PhoneVerificationStore(client, config.PHONE_OTP_HMAC_SECRET);
const mediaStore = new ListingMediaStore(client);
const listingSubmissionStore = new ListingSubmissionStore(client, config.NODE_ENV === 'test');
const authorityRiskStore = new AuthorityRiskStore(client);
const providerVerificationStore = new ProviderVerificationStore(client, config.NODE_ENV === 'test' ? 'synthetic-test-only-provider-evidence-secret' : process.env.VERIFICATION_EVIDENCE_SECRET ?? '', config.NODE_ENV === 'test');
const mediaStorage = new LocalPrivateMediaStorage(config.MEDIA_STORAGE_ROOT);
const mediaScanner = new ClamAvScanner(config.CLAMAV_HOST, config.CLAMAV_PORT);
const smsProvider = new LocalSmsSink(config.NODE_ENV);
const verifier = config.COGNITO_ISSUER && config.COGNITO_JWKS_URI && config.COGNITO_CLIENT_IDS.length > 0
  ? new CognitoAccessTokenVerifier({
      issuer: config.COGNITO_ISSUER,
      getKey: createRemoteJWKSet(new URL(config.COGNITO_JWKS_URI)),
      allowedClientIds: new Set(config.COGNITO_CLIENT_IDS),
      requiredScopes: new Set(config.AUTH_REQUIRED_SCOPES),
      provider: 'COGNITO'
    })
  : null;

const staffVerifier = config.STAFF_COGNITO_ISSUER && config.STAFF_COGNITO_CLIENT_ID ? new CognitoAccessTokenVerifier({issuer:config.STAFF_COGNITO_ISSUER,getKey:createRemoteJWKSet(new URL(`${config.STAFF_COGNITO_ISSUER}/.well-known/jwks.json`)),allowedClientIds:new Set([config.STAFF_COGNITO_CLIENT_ID]),requiredScopes:new Set(['pachi/staff']),provider:'COGNITO',strictStaff:true,...(config.STAFF_API_AUDIENCE ? {audience:config.STAFF_API_AUDIENCE} : {})}) : null;

@Module({ controllers: [StaffAttendanceAdjudicationController, AttendanceAppealController, StaffReviewModerationController, ReviewController, PublicProviderReviewController, PublicListingReviewController, ViewingController, ListingLifecycleController,OrganizationOwnerController, OrganizationAssignmentsController, BlockController, OrganizationController, StaffController, StaffVerificationController, StaffListingPhotoController, StaffListingModerationController, StaffAuthorityRiskController, PublicListingController, SavedListingController, InteractionController, ConversationController, AuthController, AccountController, PhoneVerificationController, LocalSmsDevelopmentController, ProviderController, PropertyController], providers: [AttendanceAppealAuthGuard,
  { provide: 'STAFF_AUTH_SERVICE', useValue: new StaffAuthService(new StaffStore(client), staffVerifier) },
  { provide: 'LISTING_LIFECYCLE_STORE', useValue: new ListingLifecycleStore(client) },
  { provide: 'VIEWING_STORE', useValue: new ViewingAttendanceStore(client, false) },
  { provide: 'REVIEW_STORE', useValue: new ReviewStore(client, false) },
  { provide: 'ATTENDANCE_ADJUDICATION_STORE', useValue: new AttendanceAdjudicationStore(client, false) },
  { provide: 'REVIEW_MODERATION_STORE', useValue: new ReviewModerationStore(client, false) },
  { provide: 'IDENTITY_STORE', useValue: store },
  { provide: IdentityStore, useExisting: 'IDENTITY_STORE' },
  { provide: 'PROVIDER_STORE', useValue: new ProviderStore(client) },
  { provide: 'PROVIDER_VERIFICATION_STORE', useValue: providerVerificationStore },
  { provide: ProviderStore, useExisting: 'PROVIDER_STORE' },
  { provide: 'PROPERTY_DRAFT_STORE', useValue: new PropertyDraftStore(client) },
  { provide: 'LISTING_MEDIA_STORE', useValue: mediaStore },
  { provide: 'LISTING_PHOTO_REVIEW_STORE', useValue: new ListingPhotoReviewStore(client) },
  { provide: 'LISTING_MODERATION_STORE', useValue: new ListingModerationStore(client, listingSubmissionStore) },
  { provide: 'PUBLIC_LISTING_STORE', useValue: new PublicListingStore(client) },
  { provide: 'CONVERSATION_STORE', useValue: new ConversationStore(client, false, {conversation:config.MESSAGE_CONVERSATION_LIMIT,global:config.MESSAGE_GLOBAL_LIMIT,windowSeconds:config.MESSAGE_WINDOW_SECONDS}) },
  { provide: 'BLOCK_STORE', useValue: new BlockStore(client, false) },
  SavedListingPrivacyGuard,
  { provide: 'SAVED_LISTING_STORE', useValue: new SavedListingStore(client) },
  { provide: 'INTERACTION_STORE', useValue: new InteractionStore(client, false) },
  { provide: ListingMediaStore, useExisting: 'LISTING_MEDIA_STORE' },
  { provide: 'LISTING_SUBMISSION_STORE', useValue: listingSubmissionStore },
  { provide: 'AUTHORITY_RISK_STORE', useValue: authorityRiskStore },
  { provide: ListingSubmissionStore, useExisting: 'LISTING_SUBMISSION_STORE' },
  { provide: 'LOCAL_PRIVATE_MEDIA_STORAGE', useValue: mediaStorage },
  { provide: LocalPrivateMediaStorage, useExisting: 'LOCAL_PRIVATE_MEDIA_STORAGE' },
  { provide: 'MEDIA_SCANNER', useValue: mediaScanner },
  { provide: ClamAvScanner, useExisting: 'MEDIA_SCANNER' },
  { provide: PropertyDraftStore, useExisting: 'PROPERTY_DRAFT_STORE' },
  { provide: PhoneVerificationStore, useValue: phoneStore },
  { provide: 'SMS_PROVIDER', useValue: smsProvider },
  { provide: LocalSmsSink, useValue: smsProvider },
  { provide: CognitoAccessTokenVerifier, useValue: verifier },
  { provide: 'AUTH_SERVICE', useFactory: () => new AuthService(store, verifier) },
  { provide: AuthService, useExisting: 'AUTH_SERVICE' },
  AuthGuard,
  OrganizationNoStoreGuard,
  OrganizationOwnerNoStoreGuard,
  OrganizationSettingsGuard,
  { provide: 'ORGANIZATION_ACCESS_STORE', useValue: new OrganizationAccessStore(client) },
  { provide: 'ORGANIZATION_OWNER_STORE', useValue: new OrganizationOwnerStore(client) },
  { provide: 'ORGANIZATION_STORE', useValue: new OrganizationStore(client) },
  { provide: 'ORGANIZATION_ASSIGNMENT_STORE', useValue: new OrganizationAssignmentStore(client) },
  { provide: 'PHONE_VERIFICATION_SERVICE', useFactory: () => new PhoneVerificationService(phoneStore, smsProvider) },
  { provide: PhoneVerificationService, useExisting: 'PHONE_VERIFICATION_SERVICE' }
], exports: [AuthService, 'AUTH_SERVICE', 'ORGANIZATION_ACCESS_STORE', AuthGuard, OrganizationSettingsGuard] })
export class AuthModule {}
