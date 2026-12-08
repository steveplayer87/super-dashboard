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
        ("auxiliary", "輔助")
    ]

    private let categoryBar = UIStackView()
    private var categoryButtons: [UIButton] = []
    private let collectionView: UICollectionView
    private let emptyLabel = UILabel()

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
        categoryBar.spacing = 8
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

        NSLayoutConstraint.activate([
            categoryBar.leadingAnchor.constraint(equalTo: leadingAnchor),
            categoryBar.trailingAnchor.constraint(equalTo: trailingAnchor),
            categoryBar.topAnchor.constraint(equalTo: topAnchor, constant: 2),
            categoryBar.heightAnchor.constraint(equalToConstant: 30),

            collectionView.leadingAnchor.constraint(equalTo: leadingAnchor),
            collectionView.trailingAnchor.constraint(equalTo: trailingAnchor),
            collectionView.topAnchor.constraint(equalTo: categoryBar.bottomAnchor, constant: 8),
            collectionView.bottomAnchor.constraint(equalTo: bottomAnchor),

            emptyLabel.centerXAnchor.constraint(equalTo: collectionView.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: collectionView.centerYAnchor)
        ])

        updateCategoryButtons()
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
        filteredSigns = allSigns.filter { $0.category == selectedCategory }
        emptyLabel.isHidden = !filteredSigns.isEmpty
        collectionView.reloadData()
        if resetScroll {
            collectionView.setContentOffset(.zero, animated: false)
        }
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
