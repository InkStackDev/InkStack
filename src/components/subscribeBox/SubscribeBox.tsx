import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { FaRss } from "react-icons/fa";
import styles from "./SubscribeBox.module.css";
import message from "@/components/message/Message";
import { SubscriptionService } from "@/services/SubscriptionService";

const SubscribeBox: React.FC = () => {
    const { t } = useTranslation("components");
    const [email, setEmail] = useState<string>("");
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // 邮箱验证正则
    const isValidEmail = (email: string) => {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isValidEmail(email)) {
            message.warn(t("subscribeBox.invalidEmail"));
            return;
        }

        setIsSubmitting(true);
        try {
            const result = await SubscriptionService.subscribe(email);
            if (result.status === "subscribed") {
                message.success(t("subscribeBox.success", { email }));
            } else {
                message.success(t("subscribeBox.pending", { email }));
            }
            setEmail("");
        } catch {
            // 错误提示由 Http 拦截器统一处理
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className={styles.subscribeBox}>
            <h3 className={styles.panelTitle}>
                <FaRss className={styles.titleIcon} /> {t("subscribeBox.title")}
            </h3>
            <p className={styles.subscribeDesc}>{t("subscribeBox.desc")}</p>
            <form onSubmit={handleSubmit} className={styles.subscribeForm}>
                <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("subscribeBox.placeholder")}
                    className={styles.emailInput}
                    required
                    disabled={isSubmitting}
                />
                <button type="submit" className={styles.subscribeBtn} disabled={isSubmitting}>
                    {isSubmitting ? t("subscribeBox.submitting") : t("subscribeBox.submit")}
                </button>
            </form>
        </div>
    );
};

export default SubscribeBox;
