import { AuthShellComponent } from '../auth-shell.component';
import { AuthProgressComponent } from '../auth-controls';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { supabase } from '../../core/supabase.client';
import { AuthService } from '../../core/services/auth.service';
import { DrivePromptService } from '../../core/services/drive-prompt.service';

@Component({
    selector: 'app-callback',
    standalone: true,
    imports: [AuthShellComponent, AuthProgressComponent],
    template: `
        <app-auth-shell>
            <div class="result" role="status">
                <app-auth-progress style="color: var(--blue); margin-bottom: 22px" />
                <h1>Signing you in…</h1>
                <p>You'll continue automatically.</p>
            </div>
        </app-auth-shell>
    `,
    styleUrl: '../auth-form.css'
})
export class CallbackComponent implements OnInit {
    constructor(
        private router: Router,
        private auth: AuthService,
        private drivePrompt: DrivePromptService
    ) { }

    async ngOnInit() {
        const { data, error } = await supabase.auth.getSession();

        if (data.session?.user) {
            this.auth.currentUser.set(data.session.user);

            // ── Capture & store Google refresh token ─────────────────
            // The provider_refresh_token is ONLY available right after
            // the OAuth redirect — Supabase does not persist it.
            // We store it in the profiles table so the edge function
            // can use it later to mint fresh access tokens.
            if (data.session.provider_refresh_token) {
                try {
                    await this.auth.saveProviderRefreshToken(data.session.provider_refresh_token);
                } catch (err) {
                    console.error('Failed to save provider refresh token:', err);
                    // Non-fatal — the user can still use the app, just may need
                    // to re-auth Drive later
                }
            }

            await this.drivePrompt.maybeShowFirstLoginPrompt();
            this.router.navigate(['/dashboard'], { replaceUrl: true });
        } else {
            console.error('OAuth callback failed:', error);
            this.router.navigate(['/auth/login'], { replaceUrl: true });
        }
    }
}