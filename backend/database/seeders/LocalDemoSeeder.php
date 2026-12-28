<?php

namespace Database\Seeders;

use App\Enums\UserRole;
use App\Models\Announcement;
use App\Models\Appointment;
use App\Models\CallLog;
use App\Models\ChatRoom;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\KnowledgeBaseArticle;
use App\Models\KnowledgeBaseGroup;
use App\Models\Lead;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\PurchaseOrder;
use App\Models\Reminder;
use App\Models\SalesDocument;
use App\Models\SalesItem;
use App\Models\SalesItemGroup;
use App\Models\SalesPayment;
use App\Models\SupportPredefinedReply;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use App\Models\TextMessage;
use App\Models\TimeEntry;
use App\Models\TrainingArticle;
use App\Models\TrainingBook;
use App\Models\User;
use App\Models\Vendor;
use App\Support\ModuleLock;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use App\Support\PortalPermissions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

class LocalDemoSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->isLocal() || ! config('app.demo_data')) {
            throw new LogicException('Demo data requires a local environment and CRM_DEMO_DATA=true.');
        }

        DB::transaction(function (): void {
            $customerAccount = CustomerAccount::firstOrCreate(['name' => 'Morgan Household (Demo)']);
            $anotherAccount = CustomerAccount::firstOrCreate(['name' => 'Parker Household (Demo)']);

            $admin = $this->demoUser('admin@smartchoice.test', 'Avery Bennett', UserRole::Admin);
            // Both modules are open in the demo; "demo code" opens them again after they are locked.
            ModuleLock::setCode(ModuleLock::hash('demo code'), $admin);
            foreach (ModuleLock::MODULES as $module) {
                ModuleLock::change($module, true, $admin->id);
            }
            $staff = $this->demoUser('staff@smartchoice.test', 'Jordan Ellis', UserRole::Staff);
            $coordinator = $this->demoUser('coordination@smartchoice.test', 'Casey Nguyen', UserRole::Staff);
            // A bookkeeper who may read sales, finance and purchasing but not change them.
            $bookkeeper = $this->demoUser('books@smartchoice.test', 'Drew Patel', UserRole::Staff);
            $bookkeeper->forceFill(['permissions' => [Permissions::SALES_VIEW, Permissions::PURCHASING_VIEW]])->save();
            $this->demoUser('customer@smartchoice.test', 'Jamie Morgan', UserRole::Customer, $customerAccount->id);
            // A site contact who follows the work but may not see what the account owes.
            $this->demoUser('site@smartchoice.test', 'Riley Morgan', UserRole::Customer, $customerAccount->id,
                [PortalPermissions::PROJECTS, PortalPermissions::SUPPORT]);
            // Staff member with two-step sign-in on. Demo-only secret; the browser checks compute its codes.
            $secure = $this->demoUser('secure@smartchoice.test', 'Morgan Lee', UserRole::Staff);
            if (! $secure->hasTwoFactor()) {
                $secure->forceFill(['two_factor_secret' => 'JBSWY3DPEHPK3PXP', 'two_factor_confirmed_at' => now(), 'two_factor_recovery_codes' => ['demo1-codes']])->save();
            }

            $examples = [
                ['Taylor Kitchen Remodel', 'won', 'referral', [$staff->id, $admin->id]],
                ['Bayview Addition', 'contacted', 'phone', [$coordinator->id]],
                ['Westshore Exterior Repairs', 'qualified', 'website', [$admin->id, $coordinator->id]],
                ['Riverbend Deck Replacement', 'new', 'referral', [$staff->id]],
                ['Lakeside Bathroom Renovation', 'qualified', 'website', [$staff->id, $coordinator->id]],
                ['Pinecrest Screen Enclosure', 'contacted', 'phone', [$coordinator->id]],
                ['Oak Grove Patio Extension', 'new', 'website', [$staff->id]],
            ];

            foreach ($examples as $index => [$name, $status, $source, $assignees]) {
                $lead = Lead::firstOrNew(['name' => $name, 'created_by' => $admin->id]);

                if (! $lead->exists) {
                    $lead->fill([
                        'status' => $status,
                        'source' => $source,
                        'email' => 'lead'.($index + 1).'@example.test',
                        'phone' => sprintf('(813) 555-01%02d', $index),
                    ]);
                    $lead->save();
                    $lead->assignees()->attach($assignees);
                }
            }

            $project = Project::firstOrCreate([
                'customer_account_id' => $customerAccount->id,
                'name' => 'Morgan Kitchen Renovation',
            ], [
                'status' => 'in_progress',
                'summary' => 'Cabinet installation is underway. Your project coordinator will confirm the countertop measurement date.',
            ]);
            Project::firstOrCreate([
                'customer_account_id' => $customerAccount->id,
                'name' => 'Covered Patio Planning',
            ], [
                'status' => 'planning',
                'summary' => 'Your design consultation is complete. We are preparing the layout options for your review.',
            ]);
            $project->members()->syncWithoutDetaching([$staff->id, $coordinator->id]);
            foreach ([
                ['Cabinet installation', 'in_progress', true, $staff->id],
                ['Confirm vendor quote', 'not_started', false, $coordinator->id],
            ] as [$name, $status, $visible, $assignee]) {
                if (! $project->tasks()->withTrashed()->where('name', $name)->exists()) {
                    $project->tasks()->create([
                        'name' => $name,
                        'status' => $status,
                        'client_visible' => $visible,
                    ])->assignees()->attach($assignee);
                }
            }

            Project::firstOrCreate([
                'customer_account_id' => $anotherAccount->id,
                'name' => 'Parker Exterior Refresh',
            ], [
                'status' => 'completed',
                'summary' => 'The final exterior walkthrough is complete.',
            ]);

            $this->seedFinance($admin, [$customerAccount, $anotherAccount]);
            $this->seedPurchasing($admin, $project);
            $this->seedDelivery($project, $staff, $coordinator);
            $this->seedFollowUp($project, $admin, $staff, $coordinator);
            $this->seedKnowledgeBase($admin);
            $this->seedAnnouncements($admin);
            $this->seedSavedReplies($admin);
            $this->seedPriceList($admin);
            $this->seedTraining($admin);
            $this->seedChat($admin, $staff, $coordinator);
        });
    }

    /** An open staff book, an administrators-only book with a draft, and a customer guide book. */
    private function seedTraining(User $admin): void
    {
        $books = [];
        foreach ([
            ['Getting started', 'How we work in the CRM.', true, false],
            ['Office procedures', 'Server, passwords and vendor accounts.', false, false],
            ['Your project with us', 'Guides for homeowners.', true, true],
        ] as $position => [$name, $description, $everyone, $customers]) {
            $books[$name] = TrainingBook::query()->firstOrCreate(['name' => $name], [
                'description' => $description, 'everyone' => $everyone, 'customer_visible' => $customers, 'position' => $position, 'created_by' => $admin->id,
            ]);
        }
        foreach ([
            ['Getting started', 'Logging a new lead', 'Where leads come from and what to fill in.', '<h2>Before you start</h2><p>Search for the phone number first so the same homeowner is not entered twice.</p><ul><li>Pick the source</li><li>Assign a salesperson</li></ul>', false, true],
            ['Getting started', 'Closing out a project', null, '<p>Collect the sign-off, upload final photos and send the last invoice.</p>', false, true],
            ['Office procedures', 'Server folder organization', null, '<p>Every project gets one folder named after the customer.</p>', false, true],
            ['Office procedures', 'Vendor account checklist', null, '<p>Draft: still collecting the account numbers.</p>', false, false],
            ['Your project with us', 'Preparing your home', 'A checklist for the week before work starts.', '<p>Clear the driveway, move fragile items and keep pets inside on work days.</p>', true, true],
            ['Your project with us', 'Estimator checklist', null, '<p>Internal: measure twice and photograph every wall.</p>', false, true],
        ] as $position => [$book, $title, $summary, $body, $customers, $published]) {
            TrainingArticle::query()->firstOrCreate(['training_book_id' => $books[$book]->id, 'title' => $title], [
                'summary' => $summary, 'body' => $body, 'for_customers' => $customers, 'published' => $published, 'position' => $position, 'created_by' => $admin->id,
            ]);
        }
    }

    /** A conversation between two people and a group, with messages waiting for the administrator. */
    private function seedChat(User $admin, User $staff, User $coordinator): void
    {
        $direct = ChatRoom::query()->firstOrCreate(['direct_key' => ChatRoom::directKey($admin->id, $staff->id)], ['created_by' => $staff->id]);
        $group = ChatRoom::query()->firstOrCreate(['name' => 'Marketing team'], ['created_by' => $admin->id]);
        foreach ([
            [$direct, [$admin, $staff], [[$staff, 'Good morning! The tile delivery for the Morgan kitchen is confirmed for Thursday.'], [$admin, "Great, thank you.\nCan you send the customer a note about parking?"], [$staff, 'Will do before noon.']]],
            [$group, [$admin, $staff, $coordinator], [[$coordinator, 'New before and after photos are in: https://example.com/photos'], [$admin, 'These look wonderful.']]],
        ] as [$room, $people, $messages]) {
            $room->members()->syncWithoutDetaching(array_map(fn (User $person) => $person->id, $people));
            if ($room->messages()->exists()) {
                continue;
            }
            foreach ($messages as $index => [$author, $body]) {
                $message = $room->messages()->make(['user_id' => $author->id, 'body' => $body]);
                $message->created_at = now()->subMinutes(90 - $index * 20);
                $message->save();
                $room->update(['last_message_at' => $message->created_at]);
            }
        }
    }

    /** A small price list in two groups, plus one ungrouped and one retired item. */
    private function seedPriceList(User $admin): void
    {
        $groups = [];
        foreach (['Plumbing', 'Painting & Finishing'] as $name) {
            $groups[$name] = SalesItemGroup::query()->firstOrCreate(['name' => $name])->id;
        }
        foreach ([
            ['Plumbing repairs', 'Minor plumbing repairs (leaky faucet, toilet repair)', 'Hour', 9500, 'Plumbing', true],
            ['Water heater install', '40-gallon gas water heater, haul-away included', 'Each', 145000, 'Plumbing', true],
            ['Drywall patching & painting', null, 'Hour', 5000, 'Painting & Finishing', true],
            ['Permit fee', 'City permit, filed by us', 'Each', 90000, null, true],
            ['Old exterior paint rate', null, 'Sqft', 150, 'Painting & Finishing', false],
        ] as [$description, $details, $unit, $cents, $group, $active]) {
            SalesItem::query()->firstOrCreate(['description' => $description], [
                'long_description' => $details, 'unit' => $unit, 'rate_cents' => $cents, 'active' => $active,
                'sales_item_group_id' => $group ? $groups[$group] : null, 'created_by' => $admin->id,
            ]);
        }
    }

    /** Saved ticket replies, two of them with the {contact_firstname} merge field legacy replies use. */
    private function seedSavedReplies(User $admin): void
    {
        foreach ([
            ['Visit moved for weather', "Hi {contact_firstname},\n\nRain is expected on the day of your visit, so we need to move it. We will call you with a new time on [date].\n\nKind regards,\n{email_signature}"],
            ['Kindly leave us a Google review', "Hi {contact_firstname},\n\nThank you for choosing Smart Choice. If you were happy with our work, a short Google review helps us a lot."],
            ['HOA approval needed', 'Your homeowners association has to approve the work before we start. Send us their approval letter when you have it.'],
        ] as [$name, $message]) {
            SupportPredefinedReply::query()->firstOrCreate(['name' => $name], ['message' => $message, 'created_by' => $admin->id, 'updated_by' => $admin->id]);
        }
    }

    /** One announcement for staff and one for customers. */
    private function seedAnnouncements(User $admin): void
    {
        foreach ([
            ['Team meeting on Monday', '<p>Weekly planning moves to <strong>Monday at 9:00</strong>. Bring your open estimates.</p>', true, false],
            ['Holiday office hours', '<p>The office closes at noon on Friday. Site visits go ahead as booked.</p>', false, true],
        ] as [$name, $message, $staff, $customers]) {
            Announcement::query()->firstOrCreate(['name' => $name], [
                'message' => $message, 'show_to_staff' => $staff, 'show_to_customers' => $customers,
                'show_author' => true, 'author_name' => $admin->name, 'created_by' => $admin->id,
            ]);
        }
    }

    /** Help articles: two public groups, one staff-only article and a draft. */
    private function seedKnowledgeBase(User $admin): void
    {
        $groups = [
            ['Invoices & Payments', 'invoices-payments', '#7c3aed', 'Paying invoices, deposits and receipts.', [
                ['How do I pay an invoice online?', '<p>Open the invoice from your email or the <strong>Documents</strong> page in the portal, then choose <strong>Pay by card</strong>.</p><ol><li>Check the amount due.</li><li>Enter your card details.</li><li>Keep the receipt we email you.</li></ol>', false, true],
                ['Which payment methods do you accept?', '<p>We accept cards, checks and bank transfers. Ask the office about payment schedules for larger projects.</p>', false, true],
                ['Refund policy (draft)', '<p>Being written.</p>', false, false],
            ]],
            ['Appointments & Scheduling', 'appointments-scheduling', '#3598db', 'Site visits, inspections and rescheduling.', [
                ['How do I reschedule a site visit?', '<p>Open a support ticket from the portal at least 24 hours before the visit and tell us two times that suit you.</p>', false, true],
                ['Office phone script for new leads', '<h2>Greeting</h2><p>Thank the caller and ask for their address and the kind of work.</p>', true, true],
            ]],
        ];
        foreach ($groups as $position => [$name, $slug, $color, $description, $articles]) {
            $group = KnowledgeBaseGroup::query()->firstOrCreate(['slug' => $slug], ['name' => $name, 'color' => $color, 'description' => $description, 'position' => $position + 1]);
            foreach ($articles as $order => [$subject, $body, $staffOnly, $active]) {
                KnowledgeBaseArticle::query()->firstOrCreate(['slug' => Str::slug($subject)], [
                    'knowledge_base_group_id' => $group->id, 'subject' => $subject, 'body' => $body, 'staff_only' => $staffOnly,
                    'active' => $active, 'position' => $order + 1, 'created_by' => $admin->id, 'updated_by' => $admin->id,
                ]);
            }
        }
    }

    private function seedDelivery(Project $project, User $staff, User $coordinator): void
    {
        $task = $project->tasks()->where('name', 'Cabinet installation')->first();
        if ($task === null || TaskChecklistItem::where('task_id', $task->id)->exists()) {
            return;
        }
        $today = CarbonImmutable::today();
        foreach (['Confirm cabinet delivery', 'Remove old cabinets', 'Hang upper cabinets', 'Install base cabinets', 'Final level and hardware'] as $index => $body) {
            (new TaskChecklistItem)->forceFill([
                'task_id' => $task->id, 'body' => $body, 'position' => $index + 1, 'created_by' => $coordinator->id,
                'done_at' => $index < 2 ? $today->subDays(3 - $index) : null, 'done_by' => $index < 2 ? $staff->id : null,
            ])->save();
        }
        foreach ([[$coordinator, 'Cabinets were delivered this morning. Two upper boxes are damaged; replacements are on order.', 2], [$staff, 'Thanks. I will start with the base run and leave the two uppers for Thursday.', 1]] as [$author, $body, $daysAgo]) {
            $comment = new TaskComment;
            $comment->forceFill(['task_id' => $task->id, 'user_id' => $author->id, 'body' => $body])->save();
            $comment->forceFill(['created_at' => $today->subDays($daysAgo)->setTime(10, 15)])->saveQuietly();
        }
        foreach ([[3, 240, 'Demo and haul-away'], [2, 300, 'Base cabinets'], [1, 150, 'Leveling']] as [$daysAgo, $minutes, $note]) {
            $start = $today->subDays($daysAgo)->setTime(8, 30);
            (new TimeEntry)->forceFill([
                'task_id' => $task->id, 'project_id' => $project->id, 'user_id' => $staff->id,
                'started_at' => $start, 'ended_at' => $start->addMinutes($minutes), 'minutes' => $minutes, 'note' => $note,
            ])->save();
        }
        foreach ([[$coordinator, 'task.created', 'added task Cabinet installation'], [$staff, 'task.status', 'moved Cabinet installation from Not started to In progress'], [$staff, 'checklist.done', 'checked off “Remove old cabinets” on Cabinet installation'], [$coordinator, 'comment.added', 'commented on Cabinet installation'], [$staff, 'time.logged', 'logged 2h 30m on Cabinet installation']] as [$actor, $action, $summary]) {
            ProjectActivity::record($project->id, $actor, $action, $summary, $task->id);
        }
    }

    private function seedFollowUp(Project $project, User $admin, User $staff, User $coordinator): void
    {
        if (Appointment::withTrashed()->exists()) {
            return;
        }
        $day = CarbonImmutable::now('America/New_York')->startOfDay();
        $lead = Lead::where('name', 'Lakeside Bathroom Renovation')->first();
        $plans = [
            ['Countertop measurement', 1, 10, 60, 'Morgan residence', $project->id, null, true, [$staff, $coordinator]],
            ['Bathroom walkthrough', 2, 14, 90, '42 Lakeside Dr', null, $lead?->id, false, [$staff]],
            ['Weekly site check', 0, 15, 45, 'Morgan residence', $project->id, null, false, [$coordinator]],
            ['Cabinet hardware pick-up', 3, 9, 30, 'Cabinet Supply Co.', $project->id, null, false, [$staff]],
            ['Design consult follow-up', -2, 11, 60, 'Video call', null, null, false, [$admin, $coordinator]],
        ];
        foreach ($plans as [$title, $offset, $hour, $minutes, $where, $projectId, $leadId, $visible, $people]) {
            $start = $day->addDays($offset)->setTime($hour, 0)->utc();
            $appointment = new Appointment;
            $appointment->forceFill([
                'title' => $title, 'starts_at' => $start, 'ends_at' => $start->addMinutes($minutes), 'location' => $where,
                'project_id' => $projectId, 'lead_id' => $leadId, 'customer_account_id' => $projectId ? $project->customer_account_id : null,
                'client_visible' => $visible, 'status' => $offset < 0 ? 'completed' : 'scheduled', 'created_by' => $coordinator->id,
            ])->save();
            $appointment->attendees()->sync(collect($people)->pluck('id'));
        }
        if ($lead !== null) {
            foreach ([[$staff, 'outbound', 'voicemail', 1, 'Left a message about the walkthrough time.', 3], [$staff, 'inbound', 'answered', 12, 'Wants a walk-in shower and double vanity. Budget around $25K.', 1]] as [$by, $direction, $outcome, $minutes, $notes, $daysAgo]) {
                (new CallLog)->forceFill([
                    'subject_type' => 'lead', 'subject_id' => $lead->id, 'user_id' => $by->id, 'direction' => $direction, 'outcome' => $outcome,
                    'phone' => $lead->phone, 'duration_minutes' => $minutes, 'notes' => $notes, 'called_at' => $day->subDays($daysAgo)->setTime(10, 20)->utc(),
                ])->save();
            }
            // Demo texts and a call through the business number, so the Phone page has something to show.
            if (! TextMessage::query()->exists()) {
                $leadPhone = PhoneNumber::normalize($lead->phone) ?? '+18135550100';
                foreach ([
                    ['outbound', 'Hi, this is Smart Choice. Does Thursday at 10 AM still work for the bathroom walkthrough?', 'delivered', $staff->id, 26],
                    ['inbound', 'Yes, Thursday works. Can you bring tile samples?', 'received', null, 25],
                    ['outbound', 'Will do. See you then!', 'delivered', $staff->id, 24],
                ] as [$direction, $body, $status, $by, $hoursAgo]) {
                    (new TextMessage)->forceFill(['subject_type' => 'lead', 'subject_id' => $lead->id, 'user_id' => $by, 'direction' => $direction, 'phone' => $leadPhone,
                        'body' => $body, 'status' => $status, 'read_at' => now(), 'created_at' => now()->subHours($hoursAgo), 'updated_at' => now()->subHours($hoursAgo)])->save();
                }
                (new TextMessage)->forceFill(['direction' => 'inbound', 'phone' => '+18135550199', 'body' => 'Hi, do you install screen enclosures in Tampa?',
                    'status' => 'received', 'created_at' => now()->subMinutes(40), 'updated_at' => now()->subMinutes(40)])->save();
                (new CallLog)->forceFill(['subject_type' => 'lead', 'subject_id' => $lead->id, 'direction' => 'inbound', 'outcome' => 'answered', 'phone' => $leadPhone,
                    'duration_minutes' => 4, 'duration_seconds' => 214, 'status' => 'completed', 'provider_sid' => 'CA'.str_repeat('0', 32), 'disposition' => 'Appointment set',
                    'called_at' => $day->subDays(2)->setTime(15, 5)->utc()])->save();
            }
            (new Reminder)->forceFill([
                'user_id' => $staff->id, 'created_by' => $staff->id, 'subject_type' => 'lead', 'subject_id' => $lead->id,
                'remind_at' => $day->addDays(1)->setTime(9, 0)->utc(), 'note' => 'Send the vanity options before the walkthrough.',
            ])->save();
        }
        (new Reminder)->forceFill([
            'user_id' => $staff->id, 'created_by' => $coordinator->id, 'subject_type' => 'project', 'subject_id' => $project->id,
            'remind_at' => now()->subHour(), 'notified_at' => now()->subHour(), 'note' => 'Confirm the replacement upper cabinets shipped.',
        ])->save();
        CrmNotification::send([$staff->id], null, 'reminder.due', "Reminder: {$project->name}", 'Confirm the replacement upper cabinets shipped.', "/admin/projects/{$project->id}");
        CrmNotification::send([$staff->id], $coordinator, 'appointment.invited', "{$coordinator->name} added you to Countertop measurement", null, '/admin/calendar');
    }

    /** @param  list<CustomerAccount>  $accounts */
    private function seedFinance(User $admin, array $accounts): void
    {
        if (Expense::withTrashed()->exists()) {
            return;
        }
        $today = CarbonImmutable::today();
        $plans = [
            [0, 'Kitchen cabinets and install', 9, 1840000, 1840000],
            [1, 'Exterior paint, phase 1', 8, 620000, 620000],
            [0, 'Bathroom remodel deposit', 6, 1250000, 1250000],
            [1, 'Exterior paint, phase 2', 4, 540000, 300000],
            [0, 'Deck framing and boards', 2, 980000, 400000],
            [1, 'Gutter replacement', 1, 265000, 0],
            [0, 'Monthly maintenance plan', 0, 45000, 0],
        ];
        foreach ($plans as [$account, $title, $monthsAgo, $cents, $paid]) {
            $issued = min($today, $today->subMonthsNoOverflow($monthsAgo)->startOfMonth()->addDays(4));
            $invoice = new SalesDocument;
            $invoice->forceFill([
                'customer_account_id' => $accounts[$account]->id, 'created_by' => $admin->id, 'kind' => 'invoice', 'status' => 'published',
                'title' => $title, 'items' => [['description' => $title, 'quantity' => 1, 'unit_cents' => $cents]],
                'subtotal_cents' => $cents, 'total_cents' => $cents, 'paid_cents' => $paid, 'issue_date' => $issued, 'due_date' => $issued->addDays(30),
                'published_at' => $issued, 'revision' => 2,
                'recurrence' => $monthsAgo === 0 ? 'monthly' : null, 'next_recurs_on' => $monthsAgo === 0 ? $issued->addMonthNoOverflow() : null,
            ])->save();
            if ($paid > 0) {
                (new SalesPayment)->forceFill([
                    'sales_document_id' => $invoice->id, 'amount_cents' => $paid, 'paid_on' => $issued->addDays(12),
                    'method' => $account === 0 ? 'bank_transfer' : 'check', 'reference' => $account === 0 ? null : 'CHK '.(1000 + $monthsAgo), 'recorded_by' => $admin->id,
                ])->save();
            }
        }
        $expenses = [
            ['materials', 'Cabinet order', 'Cabinet Supply Co.', 9, 760000],
            ['subcontractor', 'Electrical rough-in', 'Bright Line Electric', 8, 210000],
            ['materials', 'Exterior paint and primer', 'Sherwin-Williams', 7, 148000],
            ['equipment', 'Scaffold rental', 'United Rentals', 5, 64000],
            ['permits', 'Bathroom permit', 'City permit office', 6, 32500],
            ['vehicle', 'Truck fuel', 'Shell', 3, 41200],
            ['materials', 'Composite deck boards', 'Home Depot', 2, 388000],
            ['software', 'Design software', 'SketchUp', 1, 34900],
            ['marketing', 'Yard signs', 'Vistaprint', 0, 18900],
        ];
        foreach ($expenses as [$category, $title, $vendor, $monthsAgo, $cents]) {
            (new Expense)->forceFill([
                'category' => $category, 'title' => $title, 'vendor' => $vendor, 'amount_cents' => $cents,
                'spent_on' => min($today, $today->subMonthsNoOverflow($monthsAgo)->startOfMonth()->addDays(9)), 'billable' => $category === 'materials',
                'customer_account_id' => in_array($category, ['materials', 'subcontractor', 'permits'], true) ? $accounts[0]->id : null,
                'recorded_by' => $admin->id,
            ])->save();
        }
    }

    private function seedPurchasing(User $admin, Project $project): void
    {
        if (Vendor::withTrashed()->exists()) {
            return;
        }
        $vendor = fn (array $values): Vendor => tap(new Vendor, fn (Vendor $record) => $record->forceFill($values + ['created_by' => $admin->id, 'active' => true])->save());
        $electric = $vendor(['type' => 'subcontractor', 'name' => 'Bright Line Electric', 'trade' => 'Electrical', 'contact_name' => 'Dana Brooks', 'phone' => '(813) 555-0142',
            'license_number' => 'EC13000000', 'insurance_expires_on' => CarbonImmutable::today()->addDays(20)]);
        $vendor(['type' => 'subcontractor', 'name' => 'Gulf Coast Drywall', 'trade' => 'Drywall', 'insurance_expires_on' => CarbonImmutable::today()->addYear()]);
        $supply = $vendor(['type' => 'supplier', 'name' => 'Cabinet Supply Co.', 'trade' => 'Cabinets', 'email' => 'orders@cabinet-supply.test', 'website' => 'https://cabinet-supply.test']);
        (new PurchaseOrder)->forceFill([
            'vendor_id' => $supply->id, 'project_id' => $project->id, 'title' => 'Upper cabinets', 'status' => 'sent', 'revision' => 2,
            'items' => [['description' => 'Shaker upper, 30 in', 'quantity' => 6, 'unit_cents' => 28500], ['description' => 'Crown moulding', 'quantity' => 4, 'unit_cents' => 6200]],
            'total_cents' => 195800, 'ordered_on' => CarbonImmutable::today()->subDays(5), 'expected_on' => CarbonImmutable::today()->addDays(3), 'created_by' => $admin->id,
        ])->save();
        (new PurchaseOrder)->forceFill([
            'vendor_id' => $electric->id, 'project_id' => $project->id, 'title' => 'Kitchen circuits', 'status' => 'draft', 'revision' => 1,
            'items' => [['description' => 'Two 20 A circuits', 'quantity' => 1, 'unit_cents' => 145000]], 'total_cents' => 145000, 'created_by' => $admin->id,
        ])->save();
    }

    private function demoUser(string $email, string $name, UserRole $role, ?int $accountId = null, ?array $portalRights = null): User
    {
        $user = User::query()->where('email', $email)->first();

        if ($user) {
            return $user;
        }

        $user = new User([
            'email' => $email,
            'name' => $name,
            'password' => 'SmartChoice-demo-2026!',
        ]);
        $user->role = $role;
        $user->customer_account_id = $accountId;
        $user->portal_permissions = $role === UserRole::Customer ? ($portalRights ?? PortalPermissions::keys()) : null;
        $user->save();

        return $user;
    }
}
