import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import { authApi } from "@/api/endpoints/auth";
import { getErrorMessage } from "@/api/errors";
import { Button, Card, Text, TextField } from "@/components/ui";
import { spacing, useTheme } from "@/theme";

/** Forgot password: get a 6-digit code, then choose a new password with it. */
export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [emailed, setEmailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(t("validation.email"));
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.requestPasswordReset(email.trim());
      setEmailed(res.emailed);
      setStep("code");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t("forgot.codeInvalid"));
      return;
    }
    if (password.length < 8) {
      setError(t("forgot.passwordShort"));
      return;
    }
    if (password !== confirm) {
      setError(t("forgot.passwordMismatch"));
      return;
    }
    setBusy(true);
    try {
      await authApi.confirmPasswordReset(email.trim(), code.trim(), password);
      setStep("done");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: spacing.sm }}>
          <Text variant="title">{t("forgot.title")}</Text>
          <Text muted>
            {step === "email" ? t("forgot.intro") : step === "code" ? (emailed ? t("forgot.sentEmail") : t("forgot.sentAdmin")) : t("forgot.done")}
          </Text>
        </View>

        {step === "email" ? (
          <Card style={{ gap: spacing.lg }}>
            <TextField
              label={t("auth.email")}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholder="you@company.com"
              onSubmitEditing={() => void sendCode()}
            />
            {error ? (
              <Text color={colors.danger} accessibilityLiveRegion="assertive">
                {error}
              </Text>
            ) : null}
            <Button title={t("forgot.sendCode")} onPress={() => void sendCode()} loading={busy} />
          </Card>
        ) : null}

        {step === "code" ? (
          <Card style={{ gap: spacing.lg }}>
            <TextField
              label={t("forgot.code")}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              placeholder="123456"
            />
            <TextField
              label={t("forgot.newPassword")}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              hint={t("forgot.passwordHint")}
            />
            <TextField label={t("forgot.confirmPassword")} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />
            {error ? (
              <Text color={colors.danger} accessibilityLiveRegion="assertive">
                {error}
              </Text>
            ) : null}
            <Button title={t("forgot.save")} onPress={() => void reset()} loading={busy} />
            <Button title={t("forgot.resend")} variant="ghost" onPress={() => void sendCode()} disabled={busy} />
          </Card>
        ) : null}

        {step === "done" ? (
          <Button title={t("auth.login")} onPress={() => router.replace({ pathname: "/login", params: { email: email.trim() } })} />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
