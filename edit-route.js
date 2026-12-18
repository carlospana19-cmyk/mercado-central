export async function openEditor({auth, location, document, loadEditor}) {
    const status = document.getElementById('edit-loading');
    const showError = () => {
        if (status) status.textContent = 'No se pudo cargar el editor. Recarga para reintentar.';
    };
    const signIn = () => {
        location.href = 'login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
    };

    try {
        const {data, error} = await auth.getSession();
        if (error) return showError();
        if (!data?.session) return signIn();

        const {data: verified, error: verificationError} = await auth.getUser();
        if (verificationError?.name === 'AuthSessionMissingError' || verificationError?.status === 401) return signIn();
        if (verificationError || !verified?.user) return showError();

        const editor = await loadEditor();
        editor.initializeEditPage(verified.user.id);
    } catch {
        showError();
    }
}
