import UIKit

struct TrafficSignItem: Codable {
    let id: String
    let category: String
    let code: String
    let name: String
    let label: String
    let file: String
}

private final class TrafficSignCell: UICollectionViewCell {
    static let reuseID = "TrafficSignCell"

    private let imageView = UIImageView()

    override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.backgroundColor = .tertiarySystemFill
        contentView.layer.cornerRadius = 10
        contentView.clipsToBounds = true

        imageView.contentMode = .scaleAspectFit
        imageView.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(imageView)

        NSLayoutConstraint.activate([
            imageView.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 6),
            imageView.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -6),
            imageView.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 6),
            imageView.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -6)
        ])
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func prepareForReuse() {
        super.prepareForReuse()
        imageView.image = nil
    }

    func configure(image: UIImage?, accessibilityLabel: String) {
        imageView.image = image
        self.accessibilityLabel = accessibilityLabel
        isAccessibilityElement = true
    }

    override var isHighlighted: Bool {
        didSet {
            contentView.alpha = isHighlighted ? 0.65 : 1.0
        }
    }
}

final class TrafficSignsPanelView: UIView, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private let categories: [(key: String, title: String)] = [
        ("warning", "警告"),
        ("mandatory", "遵行"),
        ("prohibitory", "禁限"),
        ("guide", "指示"),
        ("auxiliary", "輔助"),
        ("shields", "路牌")
    ]

    private let categoryBar = UIStackView()
    private var categoryButtons: [UIButton] = []
    private let collectionView: UICollectionView
    private let emptyLabel = UILabel()

    private let shieldEditorView = UIView()
    private let shieldPreviewButton = UIButton(type: .custom)
    private let shieldPreviewImageView = UIImageView()
    private let shieldCopyButton = UIButton(type: .system)
    private var shieldKindButtons: [UIButton] = []
    private var shieldBranchButtons: [UIButton] = []
    private var shieldKind: RouteShieldKind = .freeway
    private var shieldNumber = ""
    private var shieldBranch = ""

    private var allSigns: [TrafficSignItem] = []
    private var filteredSigns: [TrafficSignItem] = []
    private var selectedCategory = "warning"
    private var hasLoaded = false
    private var lastLayoutWidth: CGFloat = 0
    private let imageCache = NSCache<NSString, UIImage>()

    var onSelectSign: ((TrafficSignItem, Data) -> Void)?
    var onPreviewSign: ((TrafficSignItem, UIImage) -> Void)?

    override init(frame: CGRect) {
        let layout = UICollectionViewFlowLayout()
        layout.scrollDirection = .vertical
        layout.minimumInteritemSpacing = 8
        layout.minimumLineSpacing = 8
        layout.sectionInset = UIEdgeInsets(top: 4, left: 0, bottom: 8, right: 0)
        collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
        super.init(frame: frame)

        imageCache.countLimit = 48
        setupUI()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        if abs(bounds.width - lastLayoutWidth) > 0.5 {
            lastLayoutWidth = bounds.width
            collectionView.collectionViewLayout.invalidateLayout()
        }
    }

    private func setupUI() {
        categoryBar.axis = .horizontal
        categoryBar.distribution = .fillEqually
        categoryBar.alignment = .fill
        categoryBar.spacing = 6
        categoryBar.translatesAutoresizingMaskIntoConstraints = false

        for category in categories {
            let button = UIButton(type: .system)
            button.setTitle(category.title, for: .normal)
            button.titleLabel?.font = .systemFont(ofSize: 12, weight: .semibold)
            button.titleLabel?.numberOfLines = 1
            button.titleLabel?.lineBreakMode = .byClipping
            button.layer.cornerRadius = 9
            button.clipsToBounds = true
            button.accessibilityIdentifier = category.key
            button.addAction(UIAction { [weak self] _ in
                self?.selectCategory(category.key)
            }, for: .touchUpInside)
            categoryBar.addArrangedSubview(button)
            categoryButtons.append(button)
        }

        collectionView.backgroundColor = .clear
        collectionView.alwaysBounceVertical = true
        collectionView.showsVerticalScrollIndicator = false
        collectionView.translatesAutoresizingMaskIntoConstraints = false
        collectionView.dataSource = self
        collectionView.delegate = self
        collectionView.register(TrafficSignCell.self, forCellWithReuseIdentifier: TrafficSignCell.reuseID)

        let longPress = UILongPressGestureRecognizer(target: self, action: #selector(handleLongPress(_:)))
        longPress.minimumPressDuration = 0.4
        collectionView.addGestureRecognizer(longPress)

        emptyLabel.text = "找不到交通標誌圖檔"
        emptyLabel.font = .systemFont(ofSize: 12)
        emptyLabel.textColor = .secondaryLabel
        emptyLabel.textAlignment = .center
        emptyLabel.isHidden = true
        emptyLabel.translatesAutoresizingMaskIntoConstraints = false

        addSubview(categoryBar)
        addSubview(collectionView)
        addSubview(emptyLabel)
        addSubview(shieldEditorView)

        setupShieldEditor()

        NSLayoutConstraint.activate([
            categoryBar.leadingAnchor.constraint(equalTo: leadingAnchor),
            categoryBar.trailingAnchor.constraint(equalTo: trailingAnchor),
            categoryBar.topAnchor.constraint(equalTo: topAnchor, constant: 2),
            categoryBar.heightAnchor.constraint(equalToConstant: 30),

            collectionView.leadingAnchor.constraint(equalTo: leadingAnchor),
            collectionView.trailingAnchor.constraint(equalTo: trailingAnchor),
            collectionView.topAnchor.constraint(equalTo: categoryBar.bottomAnchor, constant: 8),
            collectionView.bottomAnchor.constraint(equalTo: bottomAnchor),

            shieldEditorView.leadingAnchor.constraint(equalTo: leadingAnchor),
            shieldEditorView.trailingAnchor.constraint(equalTo: trailingAnchor),
            shieldEditorView.topAnchor.constraint(equalTo: categoryBar.bottomAnchor, constant: 8),
            shieldEditorView.bottomAnchor.constraint(equalTo: bottomAnchor),

            emptyLabel.centerXAnchor.constraint(equalTo: collectionView.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: collectionView.centerYAnchor)
        ])

        updateCategoryButtons()
        updateShieldEditorUI()
    }

    func ensureLoaded() {
        guard !hasLoaded else { return }
        hasLoaded = true

        let manifestURL = Bundle.main.url(forResource: "traffic_signs", withExtension: "json", subdirectory: "TrafficSigns")
            ?? Bundle.main.url(forResource: "traffic_signs", withExtension: "json")

        if let manifestURL,
           let data = try? Data(contentsOf: manifestURL),
           let decoded = try? JSONDecoder().decode([TrafficSignItem].self, from: data) {
            allSigns = decoded
        } else {
            allSigns = []
        }

        applyCategoryFilter(resetScroll: true)
    }

    private func selectCategory(_ key: String) {
        guard selectedCategory != key else { return }
        selectedCategory = key
        updateCategoryButtons()
        applyCategoryFilter(resetScroll: true)
    }

    private func updateCategoryButtons() {
        for button in categoryButtons {
            let active = button.accessibilityIdentifier == selectedCategory
            button.backgroundColor = active ? UIColor.label.withAlphaComponent(0.16) : UIColor.tertiarySystemFill
            button.setTitleColor(active ? .label : .secondaryLabel, for: .normal)
        }
    }

    private func applyCategoryFilter(resetScroll: Bool) {
        let isShieldMode = selectedCategory == "shields"
        shieldEditorView.isHidden = !isShieldMode
        collectionView.isHidden = isShieldMode
        if isShieldMode {
            emptyLabel.isHidden = true
            updateShieldEditorUI()
            return
        }
        filteredSigns = allSigns.filter { $0.category == selectedCategory }
        emptyLabel.isHidden = !filteredSigns.isEmpty
        collectionView.reloadData()
        if resetScroll {
            collectionView.setContentOffset(.zero, animated: false)
        }
    }

    private func setupShieldEditor() {
        shieldEditorView.isHidden = true
        shieldEditorView.translatesAutoresizingMaskIntoConstraints = false

        let mainRow = UIStackView()
        mainRow.axis = .horizontal
        mainRow.alignment = .fill
        mainRow.distribution = .fill
        mainRow.spacing = 10
        mainRow.translatesAutoresizingMaskIntoConstraints = false

        // Left column: live shield preview + copy button
        let leftCol = UIStackView()
        leftCol.axis = .vertical
        leftCol.alignment = .fill
        leftCol.distribution = .fill
        leftCol.spacing = 8
        leftCol.translatesAutoresizingMaskIntoConstraints = false

        shieldPreviewButton.backgroundColor = .tertiarySystemFill
        shieldPreviewButton.layer.cornerRadius = 12
        shieldPreviewButton.clipsToBounds = true
        shieldPreviewButton.translatesAutoresizingMaskIntoConstraints = false
        shieldPreviewButton.addAction(UIAction { [weak self] _ in
            self?.copyCurrentShield()
        }, for: .touchUpInside)

        let previewLongPress = UILongPressGestureRecognizer(target: self, action: #selector(handleShieldLongPress(_:)))
        previewLongPress.minimumPressDuration = 0.4
        shieldPreviewButton.addGestureRecognizer(previewLongPress)

        shieldPreviewImageView.contentMode = .scaleAspectFit
        shieldPreviewImageView.isUserInteractionEnabled = false
        shieldPreviewImageView.translatesAutoresizingMaskIntoConstraints = false
        shieldPreviewButton.addSubview(shieldPreviewImageView)

        NSLayoutConstraint.activate([
            shieldPreviewImageView.leadingAnchor.constraint(equalTo: shieldPreviewButton.leadingAnchor, constant: 8),
            shieldPreviewImageView.trailingAnchor.constraint(equalTo: shieldPreviewButton.trailingAnchor, constant: -8),
            shieldPreviewImageView.topAnchor.constraint(equalTo: shieldPreviewButton.topAnchor, constant: 8),
            shieldPreviewImageView.bottomAnchor.constraint(equalTo: shieldPreviewButton.bottomAnchor, constant: -8)
        ])

        shieldCopyButton.setTitle("複製圖片", for: .normal)
        shieldCopyButton.titleLabel?.font = .systemFont(ofSize: 12, weight: .semibold)
        shieldCopyButton.titleLabel?.numberOfLines = 1
        shieldCopyButton.titleLabel?.lineBreakMode = .byClipping
        shieldCopyButton.backgroundColor = .systemBlue
        shieldCopyButton.setTitleColor(.white, for: .normal)
        shieldCopyButton.layer.cornerRadius = 9
        shieldCopyButton.clipsToBounds = true
        shieldCopyButton.translatesAutoresizingMaskIntoConstraints = false
        shieldCopyButton.heightAnchor.constraint(equalToConstant: 32).isActive = true
        shieldCopyButton.addAction(UIAction { [weak self] _ in
            self?.copyCurrentShield()
        }, for: .touchUpInside)

        leftCol.addArrangedSubview(shieldPreviewButton)
        leftCol.addArrangedSubview(shieldCopyButton)
        leftCol.widthAnchor.constraint(equalToConstant: 112).isActive = true

        // Right column: shield kind selector + keypad
        let rightCol = UIStackView()
        rightCol.axis = .vertical
        rightCol.alignment = .fill
        rightCol.distribution = .fill
        rightCol.spacing = 6
        rightCol.translatesAutoresizingMaskIntoConstraints = false

        let kindRow = UIStackView()
        kindRow.axis = .horizontal
        kindRow.alignment = .fill
        kindRow.distribution = .fillEqually
        kindRow.spacing = 6
        kindRow.translatesAutoresizingMaskIntoConstraints = false
        kindRow.heightAnchor.constraint(equalToConstant: 28).isActive = true

        for kind in RouteShieldKind.allCases {
            let btn = UIButton(type: .system)
            btn.setTitle(kind.shortTitle, for: .normal)
            btn.titleLabel?.font = .systemFont(ofSize: 12, weight: .semibold)
            btn.titleLabel?.numberOfLines = 1
            btn.titleLabel?.lineBreakMode = .byClipping
            btn.layer.cornerRadius = 8
            btn.clipsToBounds = true
            btn.accessibilityIdentifier = kind.rawValue
            btn.addAction(UIAction { [weak self] _ in
                self?.selectShieldKind(kind)
            }, for: .touchUpInside)
            kindRow.addArrangedSubview(btn)
            shieldKindButtons.append(btn)
        }

        let keypadStack = UIStackView()
        keypadStack.axis = .vertical
        keypadStack.alignment = .fill
        keypadStack.distribution = .fillEqually
        keypadStack.spacing = 6
        keypadStack.translatesAutoresizingMaskIntoConstraints = false

        keypadStack.addArrangedSubview(makeDigitRow(["1", "2", "3", "4", "5"]))
        keypadStack.addArrangedSubview(makeDigitRow(["6", "7", "8", "9", "0"]))

        let bottomRow = UIStackView()
        bottomRow.axis = .horizontal
        bottomRow.alignment = .fill
        bottomRow.distribution = .fillEqually
        bottomRow.spacing = 6

        for branch in ["甲", "乙", "丙", "丁"] {
            let btn = makeKeyButton(title: branch)
            btn.accessibilityIdentifier = branch
            btn.addAction(UIAction { [weak self] _ in
                self?.toggleShieldBranch(branch)
            }, for: .touchUpInside)
            bottomRow.addArrangedSubview(btn)
            shieldBranchButtons.append(btn)
        }

        let deleteBtn = UIButton(type: .system)
        deleteBtn.setImage(UIImage(systemName: "delete.left"), for: .normal)
        deleteBtn.tintColor = .label
        deleteBtn.backgroundColor = .secondarySystemFill
        deleteBtn.layer.cornerRadius = 8
        deleteBtn.clipsToBounds = true
        deleteBtn.accessibilityLabel = "退格"
        deleteBtn.addAction(UIAction { [weak self] _ in
            self?.backspaceShieldInput()
        }, for: .touchUpInside)
        let clearPress = UILongPressGestureRecognizer(target: self, action: #selector(handleClearShieldInput(_:)))
        clearPress.minimumPressDuration = 0.45
        deleteBtn.addGestureRecognizer(clearPress)
        bottomRow.addArrangedSubview(deleteBtn)

        keypadStack.addArrangedSubview(bottomRow)

        rightCol.addArrangedSubview(kindRow)
        rightCol.addArrangedSubview(keypadStack)

        mainRow.addArrangedSubview(leftCol)
        mainRow.addArrangedSubview(rightCol)
        shieldEditorView.addSubview(mainRow)

        NSLayoutConstraint.activate([
            mainRow.leadingAnchor.constraint(equalTo: shieldEditorView.leadingAnchor),
            mainRow.trailingAnchor.constraint(equalTo: shieldEditorView.trailingAnchor),
            mainRow.topAnchor.constraint(equalTo: shieldEditorView.topAnchor, constant: 2),
            mainRow.bottomAnchor.constraint(equalTo: shieldEditorView.bottomAnchor, constant: -4)
        ])
    }

    private func makeDigitRow(_ digits: [String]) -> UIStackView {
        let row = UIStackView()
        row.axis = .horizontal
        row.alignment = .fill
        row.distribution = .fillEqually
        row.spacing = 6
        for digit in digits {
            let btn = makeKeyButton(title: digit)
            btn.addAction(UIAction { [weak self] _ in
                self?.appendShieldDigit(digit)
            }, for: .touchUpInside)
            row.addArrangedSubview(btn)
        }
        return row
    }

    private func makeKeyButton(title: String) -> UIButton {
        let btn = UIButton(type: .system)
        btn.setTitle(title, for: .normal)
        btn.titleLabel?.font = .monospacedDigitSystemFont(ofSize: 15, weight: .semibold)
        btn.titleLabel?.numberOfLines = 1
        btn.titleLabel?.lineBreakMode = .byClipping
        btn.setTitleColor(.label, for: .normal)
        btn.backgroundColor = .tertiarySystemFill
        btn.layer.cornerRadius = 8
        btn.clipsToBounds = true
        return btn
    }

    private func selectShieldKind(_ kind: RouteShieldKind) {
        guard shieldKind != kind else { return }
        shieldKind = kind
        shieldNumber = ""
        shieldBranch = ""
        updateShieldEditorUI()
    }

    private func appendShieldDigit(_ digit: String) {
        if shieldNumber.count >= shieldKind.maxDigits {
            shieldNumber = digit
        } else {
            shieldNumber.append(digit)
        }
        updateShieldEditorUI()
    }

    private func toggleShieldBranch(_ branch: String) {
        shieldBranch = (shieldBranch == branch) ? "" : branch
        updateShieldEditorUI()
    }

    private func backspaceShieldInput() {
        if !shieldBranch.isEmpty {
            shieldBranch = ""
        } else if !shieldNumber.isEmpty {
            shieldNumber.removeLast()
        }
        updateShieldEditorUI()
    }

    @objc private func handleClearShieldInput(_ gesture: UILongPressGestureRecognizer) {
        guard gesture.state == .began else { return }
        shieldNumber = ""
        shieldBranch = ""
        updateShieldEditorUI()
    }

    private func updateShieldEditorUI() {
        for btn in shieldKindButtons {
            let active = btn.accessibilityIdentifier == shieldKind.rawValue
            btn.backgroundColor = active ? UIColor.label.withAlphaComponent(0.16) : UIColor.tertiarySystemFill
            btn.setTitleColor(active ? .label : .secondaryLabel, for: .normal)
        }
        for btn in shieldBranchButtons {
            let active = btn.accessibilityIdentifier == shieldBranch
            btn.backgroundColor = active ? UIColor.label.withAlphaComponent(0.18) : UIColor.tertiarySystemFill
            btn.setTitleColor(active ? .label : .secondaryLabel, for: .normal)
        }
        let preview = RouteShieldRenderer.shared.render(
            kind: shieldKind,
            number: shieldNumber,
            branch: shieldBranch,
            canvasSize: 256
        )
        shieldPreviewImageView.image = preview
        shieldPreviewButton.accessibilityLabel = shieldKind.displayLabel(number: shieldNumber, branch: shieldBranch)
    }

    private func copyCurrentShield() {
        let image = RouteShieldRenderer.shared.render(
            kind: shieldKind,
            number: shieldNumber,
            branch: shieldBranch,
            canvasSize: 512
        )
        guard let data = image.pngData() else { return }
        let label = shieldKind.displayLabel(number: shieldNumber, branch: shieldBranch)
        let item = TrafficSignItem(
            id: "custom_shield_\(shieldKind.rawValue)_\(shieldNumber)_\(shieldBranch)",
            category: "shields",
            code: shieldKind.shortTitle,
            name: label,
            label: label,
            file: ""
        )
        onSelectSign?(item, data)
    }

    @objc private func handleShieldLongPress(_ gesture: UILongPressGestureRecognizer) {
        guard gesture.state == .began else { return }
        let image = RouteShieldRenderer.shared.render(
            kind: shieldKind,
            number: shieldNumber,
            branch: shieldBranch,
            canvasSize: 512
        )
        let label = shieldKind.displayLabel(number: shieldNumber, branch: shieldBranch)
        let item = TrafficSignItem(
            id: "custom_shield_preview",
            category: "shields",
            code: shieldKind.shortTitle,
            name: label,
            label: label,
            file: ""
        )
        onPreviewSign?(item, image)
    }

    private func imageURL(for item: TrafficSignItem) -> URL? {
        Bundle.main.url(forResource: item.file, withExtension: "png", subdirectory: "TrafficSigns")
            ?? Bundle.main.url(forResource: item.file, withExtension: "png")
    }

    private func loadImage(for item: TrafficSignItem) -> UIImage? {
        let key = item.file as NSString
        if let cached = imageCache.object(forKey: key) {
            return cached
        }
        guard let url = imageURL(for: item),
              let image = UIImage(contentsOfFile: url.path) else {
            return nil
        }
        imageCache.setObject(image, forKey: key)
        return image
    }

    @objc private func handleLongPress(_ gesture: UILongPressGestureRecognizer) {
        guard gesture.state == .began else { return }
        let point = gesture.location(in: collectionView)
        guard let indexPath = collectionView.indexPathForItem(at: point),
              indexPath.item < filteredSigns.count else { return }
        let item = filteredSigns[indexPath.item]
        if let image = loadImage(for: item) {
            onPreviewSign?(item, image)
        }
    }

    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        filteredSigns.count
    }

    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        guard let cell = collectionView.dequeueReusableCell(withReuseIdentifier: TrafficSignCell.reuseID, for: indexPath) as? TrafficSignCell else {
            return UICollectionViewCell()
        }
        let item = filteredSigns[indexPath.item]
        cell.configure(image: loadImage(for: item), accessibilityLabel: item.label)
        return cell
    }

    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        guard indexPath.item < filteredSigns.count else { return }
        let item = filteredSigns[indexPath.item]
        guard let url = imageURL(for: item),
              let data = try? Data(contentsOf: url) else { return }
        onSelectSign?(item, data)
    }

    func collectionView(_ collectionView: UICollectionView, layout collectionViewLayout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath) -> CGSize {
        let columns: CGFloat = 4
        let spacing: CGFloat = 8
        let totalSpacing = spacing * (columns - 1)
        let width = floor((collectionView.bounds.width - totalSpacing) / columns)
        let safeWidth = max(44, width)
        return CGSize(width: safeWidth, height: 60)
    }
}
