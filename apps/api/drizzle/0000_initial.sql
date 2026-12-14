CREATE TYPE "public"."ca_review_status" AS ENUM('pending', 'implemented_as_spec', 'deviated_pending', 'deviated_approved', 'changes_requested', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."deployment_environment" AS ENUM('dev', 'qa', 'staging', 'prod');--> statement-breakpoint
CREATE TYPE "public"."deployment_status" AS ENUM('pending', 'active', 'rolled_back', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."evidence_type" AS ENUM('file', 'function', 'commit', 'pr', 'test', 'migration');--> statement-breakpoint
CREATE TYPE "public"."global_role" AS ENUM('admin', 'member');--> statement-breakpoint
CREATE TYPE "public"."lifecycle_status" AS ENUM('active', 'superseded', 'reverted');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."origin_environment" AS ENUM('local', 'dev', 'qa', 'staging', 'prod');--> statement-breakpoint
CREATE TYPE "public"."pr_linked_by" AS ENUM('mcp', 'pr_body', 'branch_inference');--> statement-breakpoint
CREATE TYPE "public"."pr_state" AS ENUM('open', 'merged', 'closed');--> statement-breakpoint
CREATE TYPE "public"."project_role" AS ENUM('po', 'tech_lead', 'dev', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."record_review_status" AS ENUM('not_required', 'pending_review', 'approved', 'changes_requested', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."record_type" AS ENUM('implementation', 'deviation', 'review_finding', 'architectural_decision');--> statement-breakpoint
CREATE TYPE "public"."review_action" AS ENUM('approve', 'approve_with_notes', 'request_changes', 'reject', 'reply');--> statement-breakpoint
CREATE TYPE "public"."review_author_role" AS ENUM('po', 'tech_lead', 'dev', 'agent');--> statement-breakpoint
CREATE TYPE "public"."story_status" AS ENUM('open', 'in_progress', 'in_review', 'completed');--> statement-breakpoint
CREATE TYPE "public"."webhook_status" AS ENUM('processed', 'ignored', 'failed');--> statement-breakpoint
CREATE TABLE "api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"token_prefix" varchar(16) NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"scopes" text[] DEFAULT ARRAY['mcp:read', 'mcp:write']::text[] NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "ca_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"story_id" uuid NOT NULL,
	"ca_code" varchar(32) NOT NULL,
	"original_text" text NOT NULL,
	"review_status" "ca_review_status" DEFAULT 'pending' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "context_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq_number" integer NOT NULL,
	"story_id" uuid NOT NULL,
	"ca_id" uuid,
	"record_type" "record_type" NOT NULL,
	"origin_environment" "origin_environment" NOT NULL,
	"module_name" varchar(120) NOT NULL,
	"summary" text NOT NULL,
	"expected_behavior" text,
	"actual_behavior" text NOT NULL,
	"rationale" text NOT NULL,
	"env_conditions" jsonb,
	"lifecycle_status" "lifecycle_status" DEFAULT 'active' NOT NULL,
	"superseded_by" uuid,
	"review_status" "record_review_status" NOT NULL,
	"author_id" uuid,
	"agent_identifier" varchar(100),
	"search_vector" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('simple', coalesce(module_name, '') || ' ' || coalesce(summary, '')), 'A') || setweight(to_tsvector('spanish', coalesce(summary, '') || ' ' || coalesce(expected_behavior, '') || ' ' || coalesce(actual_behavior, '')), 'B') || setweight(to_tsvector('spanish', coalesce(rationale, '')), 'C')) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evidence_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_id" uuid NOT NULL,
	"evidence_type" "evidence_type" NOT NULL,
	"reference_value" varchar(500) NOT NULL,
	"line_range" varchar(64),
	"note" text
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"recipient_email" varchar(255) NOT NULL,
	"event_type" varchar(64) NOT NULL,
	"reference_code" varchar(32),
	"status" "notification_status" NOT NULL,
	"error_message" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "project_role" NOT NULL,
	CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(120) NOT NULL,
	"github_repo" varchar(255),
	"github_webhook_secret_enc" varchar(512),
	"branch_env_map" jsonb DEFAULT '{"develop":"dev","staging":"qa","main":"prod"}'::jsonb NOT NULL,
	"next_record_seq" integer DEFAULT 1 NOT NULL,
	"next_feedback_seq" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "record_deployments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_id" uuid NOT NULL,
	"environment" "deployment_environment" NOT NULL,
	"git_branch" varchar(255) NOT NULL,
	"git_tag" varchar(120),
	"commit_sha" varchar(64) NOT NULL,
	"pr_number" integer,
	"deployment_status" "deployment_status" DEFAULT 'active' NOT NULL,
	"deployed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "record_pull_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_id" uuid NOT NULL,
	"repo_full_name" varchar(255) NOT NULL,
	"pr_number" integer NOT NULL,
	"pr_url" varchar(500) NOT NULL,
	"head_branch" varchar(255),
	"base_branch" varchar(255),
	"pr_state" "pr_state" DEFAULT 'open' NOT NULL,
	"merge_commit_sha" varchar(64),
	"linked_by" "pr_linked_by" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"seq_number" integer NOT NULL,
	"record_id" uuid NOT NULL,
	"author_id" uuid,
	"author_role" "review_author_role" NOT NULL,
	"action" "review_action" NOT NULL,
	"comment" text NOT NULL,
	"is_resolved" boolean DEFAULT false NOT NULL,
	"resolved_by_record_id" uuid,
	"resolution_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"code" varchar(64) NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"technical_notes" text,
	"external_id" varchar(120),
	"external_url" varchar(500),
	"status" "story_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255),
	"global_role" "global_role" DEFAULT 'member' NOT NULL,
	"notification_prefs" jsonb DEFAULT '{"email_on_deviation":true,"email_on_release_alert":true}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"delivery_id" varchar(128) NOT NULL,
	"event_type" varchar(64) NOT NULL,
	"status" "webhook_status" NOT NULL,
	"summary" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_delivery_id_unique" UNIQUE("delivery_id")
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ca_items" ADD CONSTRAINT "ca_items_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "context_records" ADD CONSTRAINT "context_records_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "context_records" ADD CONSTRAINT "context_records_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "context_records" ADD CONSTRAINT "context_records_ca_id_ca_items_id_fk" FOREIGN KEY ("ca_id") REFERENCES "public"."ca_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "context_records" ADD CONSTRAINT "context_records_superseded_by_context_records_id_fk" FOREIGN KEY ("superseded_by") REFERENCES "public"."context_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "context_records" ADD CONSTRAINT "context_records_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_links" ADD CONSTRAINT "evidence_links_record_id_context_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."context_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_deployments" ADD CONSTRAINT "record_deployments_record_id_context_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."context_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_pull_requests" ADD CONSTRAINT "record_pull_requests_record_id_context_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."context_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_record_id_context_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."context_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_comments" ADD CONSTRAINT "review_comments_resolved_by_record_id_context_records_id_fk" FOREIGN KEY ("resolved_by_record_id") REFERENCES "public"."context_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ca_items_story_ca_code_uq" ON "ca_items" USING btree ("story_id","ca_code");--> statement-breakpoint
CREATE UNIQUE INDEX "context_records_project_seq_uq" ON "context_records" USING btree ("project_id","seq_number");--> statement-breakpoint
CREATE INDEX "context_records_search_vector_gin" ON "context_records" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "context_records_story_lifecycle_idx" ON "context_records" USING btree ("story_id","lifecycle_status");--> statement-breakpoint
CREATE INDEX "context_records_project_review_idx" ON "context_records" USING btree ("project_id","review_status");--> statement-breakpoint
CREATE UNIQUE INDEX "record_deployments_rec_env_sha_uq" ON "record_deployments" USING btree ("record_id","environment","commit_sha");--> statement-breakpoint
CREATE INDEX "record_deployments_env_status_idx" ON "record_deployments" USING btree ("environment","deployment_status");--> statement-breakpoint
CREATE UNIQUE INDEX "record_pull_requests_uq" ON "record_pull_requests" USING btree ("record_id","repo_full_name","pr_number");--> statement-breakpoint
CREATE UNIQUE INDEX "review_comments_project_seq_uq" ON "review_comments" USING btree ("project_id","seq_number");--> statement-breakpoint
CREATE INDEX "review_comments_unresolved_idx" ON "review_comments" USING btree ("project_id","is_resolved");--> statement-breakpoint
CREATE UNIQUE INDEX "stories_project_code_uq" ON "stories" USING btree ("project_id","code");