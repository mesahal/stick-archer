using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

/// <summary>
/// Reusable error/warning modal dialog. Uses assigned scene references when present,
/// otherwise instantiates Screen_ErrorModal from UIPrefabCatalog.
/// </summary>
public class ErrorModalUI : MonoBehaviour
{
    public static ErrorModalUI Instance;
    static ErrorModalUI _persistent;

    // Connection failures mostly happen in MainMenu/lobby, where no scene-authored
    // ErrorModalUI exists (only GameArena has one) — self-bootstrap a persistent
    // fallback so ShowConnectionError always has a modal to appear in.
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        EnsureInstance();
    }

    /// <summary>Returns a usable modal instance, creating the persistent fallback if
    /// no scene-authored one is alive.</summary>
    public static ErrorModalUI EnsureInstance()
    {
        if (Instance != null) return Instance;

        if (_persistent == null)
        {
            var go = new GameObject("ErrorModalUI");
            DontDestroyOnLoad(go);
            _persistent = go.AddComponent<ErrorModalUI>(); // Awake assigns Instance
        }

        Instance = _persistent;
        return Instance;
    }

    [Header("Root")]
    [Tooltip("Full-screen overlay (dim + modal)")]
    public GameObject errorOverlay;

    [Header("Content")]
    public TextMeshProUGUI titleText;
    public TextMeshProUGUI bodyText;
    public Image warningIcon;

    [Header("Action")]
    public Button okButton;
    public Button retryButton;

    [Header("Animation")]
    public CanvasGroup modalCanvasGroup;
    public float openDuration = 0.2f;

    System.Action onOkCallback;
    System.Action onRetryCallback;
    bool buttonsWired;

    void Awake()
    {
        Instance = this;
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();

        if (errorOverlay != null)
            errorOverlay.SetActive(false);
    }

    void Start()
    {
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();
    }

    void OnDestroy()
    {
        UnwireButtons();
        // Fall back to the persistent instance when a scene-authored modal unloads.
        if (Instance == this)
            Instance = _persistent != null && _persistent != this ? _persistent : null;
        if (_persistent == this)
            _persistent = null;
    }

    /// <summary>Show error modal with title and message.</summary>
    public void Show(string title, string body, System.Action onOk = null)
    {
        EnsureOverlayFromCatalog();
        ResolveReferences();
        WireButtons();

        if (titleText != null) titleText.text = title;
        if (bodyText != null) bodyText.text = body;

        onOkCallback = onOk;
        onRetryCallback = null;

        if (retryButton != null)
            retryButton.gameObject.SetActive(false);

        if (errorOverlay != null)
        {
            errorOverlay.transform.SetAsLastSibling();
            errorOverlay.SetActive(true);
        }

        if (modalCanvasGroup != null)
            StartCoroutine(AnimateOpen());
    }

    /// <summary>Show error modal with retry option.</summary>
    public void ShowWithRetry(string title, string body,
        System.Action onOk = null,
        System.Action onRetry = null)
    {
        Show(title, body, onOk);
        onRetryCallback = onRetry;

        if (retryButton != null)
            retryButton.gameObject.SetActive(true);
    }

    /// <summary>Show a connection error with retry.</summary>
    public void ShowConnectionError(string details = null)
    {
        string body = "Unable to connect to the server.";
        if (!string.IsNullOrEmpty(details))
            body += $"\n\n{details}";
        body += "\n\nPlease check your internet connection and try again.";

        ShowWithRetry("CONNECTION LOST", body,
            onOk: () =>
            {
                if (NetworkManager.Instance != null)
                    NetworkManager.Instance.ReturnToMenu();
                else
                    SceneManager.LoadScene("MainMenu");
            },
            onRetry: () => NetworkManager.Instance?.ConnectAndPlay());
    }

    void OnOk()
    {
        Hide();
        onOkCallback?.Invoke();
    }

    void OnRetry()
    {
        Hide();
        onRetryCallback?.Invoke();
    }

    void Hide()
    {
        if (errorOverlay != null)
            errorOverlay.SetActive(false);
    }

    void EnsureOverlayFromCatalog()
    {
        if (errorOverlay != null) return;

        var catalog = UIPrefabCatalog.Get();
        if (catalog == null || catalog.screenErrorModal == null)
            return;

        var parent = GetOverlayParent();
        errorOverlay = catalog.Instantiate(catalog.screenErrorModal, parent);
        if (errorOverlay != null)
        {
            CLChromePolish.Apply(errorOverlay.transform);
            errorOverlay.SetActive(false);
        }
    }

    Transform GetOverlayParent()
    {
        Canvas canvas = GetComponent<Canvas>() ?? GetComponentInParent<Canvas>(true);
        if (canvas != null)
            return canvas.transform;

        canvas = UIOverlay.CreateCanvas("RuntimeErrorModalCanvas", UIOverlay.Layer.Error);
        canvas.transform.SetParent(transform, false);
        return canvas.transform;
    }

    void ResolveReferences()
    {
        if (errorOverlay == null)
        {
            Transform found = FindDeep(transform, "Screen_ErrorModal")
                ?? FindDeep(transform, "ErrorOverlay");
            if (found != null)
                errorOverlay = found.gameObject;
        }

        if (errorOverlay == null) return;

        if (titleText == null)
            titleText = FindDeep(errorOverlay.transform, "TitleText")?.GetComponent<TextMeshProUGUI>();
        if (bodyText == null)
            bodyText = FindDeep(errorOverlay.transform, "BodyText")?.GetComponent<TextMeshProUGUI>();
        if (warningIcon == null)
            warningIcon = FindDeep(errorOverlay.transform, "WarningIcon")?.GetComponent<Image>();
        if (okButton == null)
            okButton = FindDeep(errorOverlay.transform, "OkButton")?.GetComponent<Button>();
        if (retryButton == null)
            retryButton = FindDeep(errorOverlay.transform, "RetryButton")?.GetComponent<Button>();
        if (modalCanvasGroup == null)
            modalCanvasGroup = FindDeep(errorOverlay.transform, "Card")?.GetComponent<CanvasGroup>();
    }

    void WireButtons()
    {
        UnwireButtons();

        if (okButton != null)
            okButton.onClick.AddListener(OnOk);
        if (retryButton != null)
            retryButton.onClick.AddListener(OnRetry);

        buttonsWired = true;
    }

    void UnwireButtons()
    {
        if (!buttonsWired) return;

        if (okButton != null)
            okButton.onClick.RemoveListener(OnOk);
        if (retryButton != null)
            retryButton.onClick.RemoveListener(OnRetry);

        buttonsWired = false;
    }

    System.Collections.IEnumerator AnimateOpen()
    {
        if (modalCanvasGroup == null) yield break;

        var rect = modalCanvasGroup.GetComponent<RectTransform>();
        modalCanvasGroup.alpha = 0f;
        if (rect != null) rect.localScale = Vector3.one * 0.9f;

        float elapsed = 0f;
        while (elapsed < openDuration)
        {
            elapsed += Time.unscaledDeltaTime;
            float t = Mathf.Clamp01(elapsed / openDuration);
            float ease = 1f - Mathf.Pow(1f - t, 3f);

            modalCanvasGroup.alpha = ease;
            if (rect != null)
                rect.localScale = Vector3.Lerp(Vector3.one * 0.9f, Vector3.one, ease);
            yield return null;
        }

        modalCanvasGroup.alpha = 1f;
        if (rect != null) rect.localScale = Vector3.one;
    }

    static Transform FindDeep(Transform root, string objectName)
    {
        if (root == null) return null;
        if (root.name == objectName) return root;
        for (int i = 0; i < root.childCount; i++)
        {
            Transform found = FindDeep(root.GetChild(i), objectName);
            if (found != null) return found;
        }
        return null;
    }
}
