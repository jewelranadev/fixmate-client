"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { validateProfileForm } from "@/lib/validators";
import ProfileSection from "./ProfileSection";

const valueOf = (form, name) =>
  form?.elements?.namedItem(name)?.value?.trim() ?? "";

function normalizeUser(user) {
  return {
    ...user,
    createdAt:
      user?.createdAt instanceof Date
        ? user.createdAt.toISOString()
        : (user?.createdAt ?? ""),
  };
}

export default function ProfileClient({ initialUser }) {
  const router = useRouter();
  const session = authClient.useSession();
  const [user, setUser] = useState(() => normalizeUser(initialUser));
  const [formKey, setFormKey] = useState(0);
  const [imageUrl, setImageUrl] = useState(initialUser?.image ?? "");
  const [imageError, setImageError] = useState("");
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);
  // Ref guard closes the gap between two clicks in the same tick.
  const submittingRef = useRef(false);

  function showError(err, fallbackMessage) {
    const apiErrors = err?.errors || {};
    const { image: imageMessage, ...fieldErrors } = apiErrors;
    if (Object.keys(fieldErrors).length) setErrors(fieldErrors);
    if (imageMessage) setImageError(imageMessage);
    const text = err?.message || fallbackMessage;
    setStatus("error");
    setMessage(text);
    toast.error(text);
  }

  // Single persistence path shared by the Save button and the image upload.
  async function persistProfile(values, { remount = true, announce = true } = {}) {
    const res = await apiFetch("/api/users/profile", {
      method: "PATCH",
      body: values,
    });

    const updatedUser = normalizeUser(res.user ?? { ...user, ...values });
    setUser(updatedUser);
    setImageUrl(updatedUser.image ?? "");
    if (remount) setFormKey((key) => key + 1); // defaultValues reflect saved data

    if (announce) {
      setStatus("success");
      setMessage("Profile updated successfully");
      toast.success("Profile updated successfully");
    }

    // Both the server-rendered page and the Better Auth session must see the
    // saved image so navbar/topbar/sidebar avatars update without a logout.
    router.refresh();
    try {
      await session.refetch?.();
    } catch (error) {
      // The profile is already saved. A stale session is not a save failure;
      // the next session read will pick the new image up from MongoDB.
      console.warn("Session refresh after profile update failed:", error);
    }
    return updatedUser;
  }

  async function handleSubmit(event) {
    if (submittingRef.current) return;
    const form = event.currentTarget.form;

    const values = {
      name: valueOf(form, "name"),
      phone: valueOf(form, "phone"),
      area: valueOf(form, "area"),
      bio: valueOf(form, "bio"),
      image: imageUrl,
    };

    setErrors({});
    setImageError("");
    setStatus("idle");
    setMessage("");

    const validationErrors = validateProfileForm(values);
    if (Object.keys(validationErrors).length) {
      const { image: imageMessage, ...fieldErrors } = validationErrors;
      setErrors(fieldErrors);
      if (imageMessage) setImageError(imageMessage);
      setStatus("error");
      const text = "Check the highlighted fields and try again.";
      setMessage(text);
      toast.error(text);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await persistProfile(values);
    } catch (err) {
      showError(err, "Could not update your profile");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleImageUpload(url) {
    const previousUrl = imageUrl;
    setImageUrl(url);
    setImageError("");
    setStatus("idle");
    setMessage("");
    setIsSavingImage(true);
    try {
      // Persist right away through the existing profile endpoint. Sending only
      // `image` keeps any in-progress form edits intact.
      await persistProfile({ image: url }, { remount: false, announce: false });
      toast.success("Profile photo updated");
    } catch (err) {
      // Never leave an unsaved photo looking like a successful update.
      setImageUrl(previousUrl);
      showError(err, "Could not save your profile photo");
    } finally {
      setIsSavingImage(false);
    }
  }

  return (
    <ProfileSection
      key={formKey}
      user={user}
      errors={errors}
      status={status}
      message={message}
      isSubmitting={isSubmitting}
      isSavingImage={isSavingImage}
      imageUrl={imageUrl}
      imageError={imageError}
      onImageUpload={handleImageUpload}
      onImageError={setImageError}
      onSubmit={handleSubmit}
    />
  );
}
